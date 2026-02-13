import { array, boolean, Decoder, nullable, number, object, optional, string } from 'decoders';
import { Profile, profileDecoder } from './profile';

export interface CoAuthorInfo {
  username: string;
  email: string;
}

export interface LockInfo {
  username: string;
  id: number;
}

export interface Article {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  author: Profile;
  coAuthors: CoAuthorInfo[];
  lockedBy: LockInfo | null;
  lockedAt: string | null;
}

const coAuthorDecoder = object({
  username: string,
  email: string,
});

const lockInfoDecoder = object({
  username: string,
  id: number,
});

export const articleDecoder: Decoder<Article> = object({
  slug: string,
  title: string,
  description: string,
  body: string,
  tagList: array(string),
  createdAt: string,
  updatedAt: string,
  favorited: boolean,
  favoritesCount: number,
  author: profileDecoder,
  coAuthors: optional(array(coAuthorDecoder)),
  lockedBy: optional(nullable(lockInfoDecoder)),
  lockedAt: optional(nullable(string)),
}).transform((a) => ({
  ...a,
  coAuthors: a.coAuthors ?? [],
  lockedBy: a.lockedBy ?? null,
  lockedAt: a.lockedAt ?? null,
}));

export interface MultipleArticles {
  articles: Article[];
  articlesCount: number;
}

export const multipleArticlesDecoder: Decoder<MultipleArticles> = object({
  articles: array(articleDecoder),
  articlesCount: number,
});

export interface ArticleForEditor {
  title: string;
  description: string;
  body: string;
  tagList: string[];
  coAuthors: string[];
}

export interface ArticlesFilters {
  tag?: string;
  author?: string;
  favorited?: string;
  limit?: number;
  offset?: number;
}

export interface FeedFilters {
  limit?: number;
  offset?: number;
}
