import { EntityManager, QueryOrder, wrap } from '@mikro-orm/core';
import { EntityRepository } from '@mikro-orm/mysql';
import { InjectRepository } from '@mikro-orm/nestjs';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { User } from '../user/user.entity';
import { Article } from './article.entity';
import { IArticleRO, IArticlesRO, ICommentsRO } from './article.interface';
import { Comment } from './comment.entity';
import { CreateArticleDto, CreateCommentDto } from './dto';

@Injectable()
export class ArticleService {
  // Lock timeout: 5 minutes
  private static LOCK_TIMEOUT_MS = 5 * 60 * 1000;

  constructor(
    private readonly em: EntityManager,
    @InjectRepository(Article)
    private readonly articleRepository: EntityRepository<Article>,
    @InjectRepository(Comment)
    private readonly commentRepository: EntityRepository<Comment>,
    @InjectRepository(User)
    private readonly userRepository: EntityRepository<User>,
  ) {}

  // ─── Lock helpers ───

  private isLockExpired(article: Article): boolean {
    if (!article.lockedBy || !article.lockedAt) return true;
    return Date.now() - article.lockedAt.getTime() > ArticleService.LOCK_TIMEOUT_MS;
  }

  async lockArticle(userId: number, slug: string) {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );

    // Check permission: user must be author or co-author
    const isAuthor = article.author.id === userId;
    const isCoAuthor = article.coAuthors.getItems().some((u) => u.id === userId);
    if (!isAuthor && !isCoAuthor) {
      throw new HttpException(
        { errors: { article: ['You are not authorized to edit this article.'] } },
        HttpStatus.FORBIDDEN,
      );
    }

    // If already locked by this user, just renew
    if (article.lockedBy && article.lockedBy.id === userId) {
      article.lockedAt = new Date();
      await this.em.flush();
      return { locked: true, lockedBy: { username: article.lockedBy.username, id: article.lockedBy.id } };
    }

    // If locked by someone else and not expired, deny
    if (article.lockedBy && !this.isLockExpired(article)) {
      throw new HttpException(
        {
          errors: { lock: [`Article is currently being edited by ${article.lockedBy.username}.`] },
          lockedBy: { username: article.lockedBy.username, id: article.lockedBy.id },
        },
        HttpStatus.CONFLICT,
      );
    }

    // Acquire lock
    const user = await this.userRepository.findOneOrFail(userId);
    article.lockedBy = user;
    article.lockedAt = new Date();
    await this.em.flush();

    return { locked: true, lockedBy: { username: user.username, id: user.id } };
  }

  async heartbeat(userId: number, slug: string) {
    const article = await this.articleRepository.findOneOrFail({ slug }, { populate: ['lockedBy'] });

    // Check if the lock is still held by this user
    if (!article.lockedBy || article.lockedBy.id !== userId) {
      throw new HttpException(
        {
          errors: { lock: ['You no longer hold the lock on this article.'] },
          forcedUnlock: true,
        },
        HttpStatus.CONFLICT,
      );
    }

    // Renew lock timestamp
    article.lockedAt = new Date();
    await this.em.flush();

    return { locked: true };
  }

  async releaseLock(userId: number, slug: string) {
    const article = await this.articleRepository.findOneOrFail({ slug }, { populate: ['lockedBy'] });

    // Only release if the user holds the lock
    if (article.lockedBy && article.lockedBy.id === userId) {
      article.lockedBy = null;
      article.lockedAt = null;
      await this.em.flush();
    }

    return { message: 'Lock released.' };
  }

  async forceUnlockArticle(userId: number, slug: string) {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'lockedBy'] },
    );

    // Only the original author can force unlock
    if (article.author.id !== userId) {
      throw new HttpException(
        { errors: { lock: ['Only the original author can forcibly unlock the article.'] } },
        HttpStatus.FORBIDDEN,
      );
    }

    const previousLockedBy = article.lockedBy
      ? { username: article.lockedBy.username, id: article.lockedBy.id }
      : null;

    // Set lock to the original author
    const user = await this.userRepository.findOneOrFail(userId);
    article.lockedBy = user;
    article.lockedAt = new Date();
    await this.em.flush();

    return {
      locked: true,
      lockedBy: { username: user.username, id: user.id },
      previousLockedBy,
    };
  }

  async getLockStatus(slug: string) {
    const article = await this.articleRepository.findOneOrFail({ slug }, { populate: ['lockedBy'] });

    const isExpired = this.isLockExpired(article);

    return {
      locked: !!article.lockedBy && !isExpired,
      lockedBy:
        article.lockedBy && !isExpired
          ? { username: article.lockedBy.username, id: article.lockedBy.id }
          : null,
      lockedAt: article.lockedAt && !isExpired ? article.lockedAt.toISOString() : null,
    };
  }

  // ─── Article CRUD ───

  async findAll(userId: number, query: Record<string, string>): Promise<IArticlesRO> {
    const user = userId
      ? await this.userRepository.findOne(userId, { populate: ['followers', 'favorites'] })
      : undefined;
    const qb = this.articleRepository.createQueryBuilder('a').select('a.*').leftJoin('a.author', 'u');

    if ('tag' in query) {
      qb.andWhere({ tagList: new RegExp(query.tag) });
    }

    if ('author' in query) {
      const author = await this.userRepository.findOne({ username: query.author });

      if (!author) {
        return { articles: [], articlesCount: 0 };
      }

      qb.andWhere({ author: author.id });
    }

    if ('favorited' in query) {
      const author = await this.userRepository.findOne({ username: query.favorited }, { populate: ['favorites'] });

      if (!author) {
        return { articles: [], articlesCount: 0 };
      }

      const ids = author.favorites.$.getIdentifiers();
      qb.andWhere({ author: ids });
    }

    qb.orderBy({ createdAt: QueryOrder.DESC });
    const res = await qb.clone().count('id', true).execute('get');
    const articlesCount = res.count;

    if ('limit' in query) {
      qb.limit(+query.limit);
    }

    if ('offset' in query) {
      qb.offset(+query.offset);
    }

    const ids = (await qb.getResult()).map((a) => a.id);
    const articles = await this.articleRepository.find(
      { id: { $in: ids } },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );
    return { articles: articles.map((a) => a.toJSON(user!)), articlesCount };
  }

  async findFeed(userId: number, query: Record<string, string>): Promise<IArticlesRO> {
    const user = userId
      ? await this.userRepository.findOne(userId, { populate: ['followers', 'favorites'] })
      : undefined;
    const res = await this.articleRepository.findAndCount(
      { author: { followers: userId } },
      {
        populate: ['author', 'coAuthors', 'lockedBy'],
        orderBy: { createdAt: QueryOrder.DESC },
        limit: +query.limit,
        offset: +query.offset,
      },
    );

    return { articles: res[0].map((a) => a.toJSON(user!)), articlesCount: res[1] };
  }

  async findOne(userId: number, where: Partial<Article>): Promise<IArticleRO> {
    const user = userId
      ? await this.userRepository.findOneOrFail(userId, { populate: ['followers', 'favorites'] })
      : undefined;
    const article = await this.articleRepository.findOne(where, {
      populate: ['author', 'coAuthors', 'lockedBy'],
    });
    return { article: article && article.toJSON(user) } as IArticleRO;
  }

  async addComment(userId: number, slug: string, dto: CreateCommentDto) {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );
    const author = await this.userRepository.findOneOrFail(userId);
    const comment = new Comment(author, article, dto.body);
    await this.em.persistAndFlush(comment);

    return { comment, article: article.toJSON(author) };
  }

  async deleteComment(userId: number, slug: string, id: number): Promise<IArticleRO> {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );
    const user = await this.userRepository.findOneOrFail(userId);
    const comment = this.commentRepository.getReference(id);

    if (article.comments.contains(comment)) {
      article.comments.remove(comment);
      await this.em.removeAndFlush(comment);
    }

    return { article: article.toJSON(user) };
  }

  async favorite(id: number, slug: string): Promise<IArticleRO> {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );
    const user = await this.userRepository.findOneOrFail(id, { populate: ['favorites', 'followers'] });

    if (!user.favorites.contains(article)) {
      user.favorites.add(article);
      article.favoritesCount++;
    }

    await this.em.flush();
    return { article: article.toJSON(user) };
  }

  async unFavorite(id: number, slug: string): Promise<IArticleRO> {
    const article = await this.articleRepository.findOneOrFail(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );
    const user = await this.userRepository.findOneOrFail(id, { populate: ['followers', 'favorites'] });

    if (user.favorites.contains(article)) {
      user.favorites.remove(article);
      article.favoritesCount--;
    }

    await this.em.flush();
    return { article: article.toJSON(user) };
  }

  async findComments(slug: string): Promise<ICommentsRO> {
    const article = await this.articleRepository.findOne({ slug }, { populate: ['comments'] });
    return { comments: article!.comments.getItems() };
  }

  async create(userId: number, dto: CreateArticleDto) {
    const user = await this.userRepository.findOne(
      { id: userId },
      { populate: ['followers', 'favorites', 'articles'] },
    );
    const article = new Article(user!, dto.title, dto.description, dto.body);
    article.tagList.push(...dto.tagList);

    // Handle co-authors
    if (dto.coAuthors && dto.coAuthors.length > 0) {
      for (const email of dto.coAuthors) {
        const trimmedEmail = email.trim();
        if (!trimmedEmail) continue;
        const coAuthor = await this.userRepository.findOne({ email: trimmedEmail });
        if (coAuthor && coAuthor.id !== userId) {
          article.coAuthors.add(coAuthor);
        }
      }
    }

    user?.articles.add(article);
    await this.em.flush();

    return { article: article.toJSON(user!) };
  }

  async update(userId: number, slug: string, articleData: any): Promise<IArticleRO> {
    const user = await this.userRepository.findOne(
      { id: userId },
      { populate: ['followers', 'favorites', 'articles'] },
    );
    const article = await this.articleRepository.findOne(
      { slug },
      { populate: ['author', 'coAuthors', 'lockedBy'] },
    );

    if (!article) {
      throw new HttpException({ errors: { article: ['Article not found.'] } }, HttpStatus.NOT_FOUND);
    }

    // Check permission: user must be author or co-author
    const isAuthor = article.author.id === userId;
    const isCoAuthor = article.coAuthors.getItems().some((u) => u.id === userId);
    if (!isAuthor && !isCoAuthor) {
      throw new HttpException(
        { errors: { article: ['You are not authorized to edit this article.'] } },
        HttpStatus.FORBIDDEN,
      );
    }

    // Extract coAuthors and lock fields before assigning to prevent MikroORM conflicts
    const { coAuthors, lockedBy, lockedAt, ...rest } = articleData;
    wrap(article).assign(rest);

    // Handle co-authors update (only the original author can change co-authors)
    if (coAuthors !== undefined && isAuthor) {
      article.coAuthors.removeAll();
      for (const email of coAuthors) {
        const trimmedEmail = (email as string).trim();
        if (!trimmedEmail) continue;
        const coAuthor = await this.userRepository.findOne({ email: trimmedEmail });
        if (coAuthor && coAuthor.id !== userId) {
          article.coAuthors.add(coAuthor);
        }
      }
    }

    // Release lock on save
    if (article.lockedBy && article.lockedBy.id === userId) {
      article.lockedBy = null;
      article.lockedAt = null;
    }

    await this.em.flush();

    return { article: article!.toJSON(user!) };
  }

  async delete(slug: string) {
    return this.articleRepository.nativeDelete({ slug });
  }
}
