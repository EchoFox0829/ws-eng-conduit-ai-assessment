import { FormEvent, useEffect } from 'react';
import { createArticle, getAllUsers } from '../../../services/conduit';
import { store } from '../../../state/store';
import { ArticleEditor } from '../../ArticleEditor/ArticleEditor';
import {
  initializeEditor,
  setAvailableUsers,
  setOriginalAuthor,
  startSubmitting,
  updateErrors,
} from '../../ArticleEditor/ArticleEditor.slice';

export function NewArticle() {
  useEffect(() => {
    store.dispatch(initializeEditor());

    // Set current user as original author
    const currentUser = store.getState().app.user;
    if (currentUser) {
      store.dispatch(setOriginalAuthor({ username: currentUser.username, isOriginalAuthor: true }));
    }

    // Load available users for co-author dropdown
    getAllUsers()
      .then((users) => store.dispatch(setAvailableUsers(users)))
      .catch(() => {});
  }, [null]);

  return <ArticleEditor onSubmit={onSubmit} />;
}

async function onSubmit(ev: FormEvent) {
  ev.preventDefault();
  store.dispatch(startSubmitting());
  const result = await createArticle(store.getState().editor.article);

  result.match({
    err: (errors) => store.dispatch(updateErrors(errors)),
    ok: ({ slug }) => {
      location.hash = `#/article/${slug}`;
    },
  });
}
