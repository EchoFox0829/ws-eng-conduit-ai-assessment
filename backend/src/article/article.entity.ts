import {
  ArrayType,
  Collection,
  Entity,
  EntityDTO,
  ManyToMany,
  ManyToOne,
  OneToMany,
  PrimaryKey,
  Property,
  wrap,
} from '@mikro-orm/core';
import slug from 'slug';

import { User } from '../user/user.entity';
import { Comment } from './comment.entity';

@Entity()
export class Article {
  @PrimaryKey({ type: 'number' })
  id: number;

  @Property({ fieldName: 'slug' })
  slug: string;

  @Property({ fieldName: 'title' })
  title: string;

  @Property({ fieldName: 'description' })
  description = '';

  @Property({ fieldName: 'body' })
  body = '';

  @Property({ type: 'date', fieldName: 'created_at' })
  createdAt = new Date();

  @Property({ type: 'date', onUpdate: () => new Date(), fieldName: 'updated_at' })
  updatedAt = new Date();

  @Property({ type: ArrayType, fieldName: 'tag_list' })
  tagList: string[] = [];

  @ManyToOne(() => User, { fieldName: 'author_id' })
  author: User;

  @OneToMany(() => Comment, (comment) => comment.article, { eager: true, orphanRemoval: true })
  comments = new Collection<Comment>(this);

  @Property({ type: 'number', fieldName: 'favorites_count' })
  favoritesCount = 0;

  @ManyToMany(() => User, undefined, {
    owner: true,
    pivotTable: 'article_co_authors',
    joinColumn: 'article_id',
    inverseJoinColumn: 'user_id',
  })
  coAuthors = new Collection<User>(this);

  @ManyToOne(() => User, { fieldName: 'locked_by', nullable: true })
  lockedBy?: User | null;

  @Property({ type: 'date', fieldName: 'locked_at', nullable: true })
  lockedAt?: Date | null;

  constructor(author: User, title: string, description: string, body: string) {
    this.author = author;
    this.title = title;
    this.description = description;
    this.body = body;
    this.slug = slug(title, { lower: true }) + '-' + ((Math.random() * Math.pow(36, 6)) | 0).toString(36);
  }

  toJSON(user?: User) {
    const o = wrap<Article>(this).toObject() as ArticleDTO;
    o.favorited = user && user.favorites.isInitialized() ? user.favorites.contains(this) : false;
    o.author = this.author.toJSON(user);

    // Co-authors
    o.coAuthors =
      this.coAuthors && this.coAuthors.isInitialized()
        ? this.coAuthors.getItems().map((u) => ({ username: u.username, email: u.email }))
        : [];

    // Lock info
    if (this.lockedBy && wrap(this.lockedBy).isInitialized()) {
      o.lockedBy = { username: this.lockedBy.username, id: this.lockedBy.id };
    } else {
      o.lockedBy = null;
    }
    o.lockedAt = this.lockedAt ? this.lockedAt.toISOString() : null;

    return o;
  }
}

export interface ArticleDTO extends Omit<EntityDTO<Article>, 'coAuthors' | 'lockedBy' | 'lockedAt'> {
  favorited?: boolean;
  coAuthors?: { username: string; email: string }[];
  lockedBy?: { username: string; id: number } | null;
  lockedAt?: string | null;
}
