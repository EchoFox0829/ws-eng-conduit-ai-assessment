import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { ArticleForEditor, CoAuthorInfo } from '../../types/article';
import * as R from 'ramda';
import { GenericErrors } from '../../types/error';

export interface EditorState {
  article: ArticleForEditor;
  tag: string;
  submitting: boolean;
  errors: GenericErrors;
  loading: boolean;
  availableUsers: CoAuthorInfo[];
  originalAuthor: string | null;
  isOriginalAuthor: boolean;
}

const initialState: EditorState = {
  article: { title: '', body: '', tagList: [], description: '', coAuthors: [] },
  tag: '',
  submitting: false,
  errors: {},
  loading: true,
  availableUsers: [],
  originalAuthor: null,
  isOriginalAuthor: false,
};

const slice = createSlice({
  name: 'editor',
  initialState,
  reducers: {
    initializeEditor: () => initialState,
    updateField: (
      state,
      { payload: { name, value } }: PayloadAction<{ name: keyof EditorState['article'] | 'tag'; value: string }>,
    ) => {
      if (name === 'tag') {
        state.tag = value;
        return;
      }

      if (name !== 'tagList' && name !== 'coAuthors') {
        (state.article as any)[name] = value;
      }
    },
    updateErrors: (state, { payload: errors }: PayloadAction<GenericErrors>) => {
      state.errors = errors;
      state.submitting = false;
    },
    startSubmitting: (state) => {
      state.submitting = true;
    },
    addTag: (state) => {
      if (state.tag.length > 0) {
        state.article.tagList.push(state.tag);
        state.tag = '';
      }
    },
    removeTag: (state, { payload: index }: PayloadAction<number>) => {
      state.article.tagList = R.remove(index, 1, state.article.tagList);
    },
    loadArticle: (state, { payload: article }: PayloadAction<ArticleForEditor>) => {
      state.article = article;
      state.loading = false;
    },
    setAvailableUsers: (state, { payload: users }: PayloadAction<CoAuthorInfo[]>) => {
      state.availableUsers = users;
    },
    setOriginalAuthor: (state, { payload }: PayloadAction<{ username: string; isOriginalAuthor: boolean }>) => {
      state.originalAuthor = payload.username;
      state.isOriginalAuthor = payload.isOriginalAuthor;
    },
    updateCoAuthors: (state, { payload: coAuthors }: PayloadAction<string[]>) => {
      state.article.coAuthors = coAuthors;
    },
    addCoAuthor: (state, { payload: email }: PayloadAction<string>) => {
      if (!state.article.coAuthors.includes(email)) {
        state.article.coAuthors.push(email);
      }
    },
    removeCoAuthor: (state, { payload: email }: PayloadAction<string>) => {
      state.article.coAuthors = state.article.coAuthors.filter((e) => e !== email);
    },
  },
});

export const {
  initializeEditor,
  updateField,
  startSubmitting,
  addTag,
  removeTag,
  updateErrors,
  loadArticle,
  setAvailableUsers,
  setOriginalAuthor,
  updateCoAuthors,
  addCoAuthor,
  removeCoAuthor,
} = slice.actions;

export default slice.reducer;
