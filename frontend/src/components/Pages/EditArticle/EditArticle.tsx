import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  forceUnlockArticle,
  getAllUsers,
  getArticle,
  heartbeatArticle,
  lockArticle,
  unlockArticle,
  updateArticle,
} from '../../../services/conduit';
import { store } from '../../../state/store';
import { useStore } from '../../../state/storeHooks';
import { ArticleEditor } from '../../ArticleEditor/ArticleEditor';
import {
  initializeEditor,
  loadArticle,
  setAvailableUsers,
  setOriginalAuthor,
  startSubmitting,
  updateCoAuthors,
  updateErrors,
} from '../../ArticleEditor/ArticleEditor.slice';

type LockStatus = 'acquiring' | 'acquired' | 'denied' | 'lost' | null;

export function EditArticle() {
  const { slug } = useParams<{ slug: string }>();
  const { loading, isOriginalAuthor } = useStore(({ editor }) => editor);

  const [lockStatus, setLockStatus] = useState<LockStatus>(null);
  const [lockedByUsername, setLockedByUsername] = useState<string | null>(null);
  const [showForcedPopup, setShowForcedPopup] = useState(false);
  const [savedContent, setSavedContent] = useState<string | null>(null);

  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const slugRef = useRef(slug);
  slugRef.current = slug;

  // Load article and attempt lock
  useEffect(() => {
    if (!slug) return;
    _loadArticleAndLock(slug, setLockStatus, setLockedByUsername);

    return () => {
      // Cleanup: release lock and stop heartbeat on unmount/navigate away
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      // Fire-and-forget unlock
      unlockArticle(slug).catch(() => {});
    };
  }, [slug]);

  // Start heartbeat when lock is acquired
  useEffect(() => {
    if (lockStatus === 'acquired' && slug) {
      heartbeatRef.current = setInterval(async () => {
        try {
          await heartbeatArticle(slug);
        } catch {
          // Lock lost (force unlock or expired)
          if (heartbeatRef.current) {
            clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
          }
          setLockStatus('lost');
          // Get current editor content for backup
          const currentContent = store.getState().editor.article.body;
          setSavedContent(currentContent);
          setShowForcedPopup(true);
        }
      }, 15000); // Heartbeat every 15 seconds

      return () => {
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
      };
    }
  }, [lockStatus, slug]);

  const handleForceUnlock = useCallback(async () => {
    if (!slug) return;
    try {
      const result = await forceUnlockArticle(slug);
      setLockStatus('acquired');
      setLockedByUsername(null);

      // Start heartbeat again
      if (heartbeatRef.current) clearInterval(heartbeatRef.current);
      heartbeatRef.current = setInterval(async () => {
        try {
          await heartbeatArticle(slug);
        } catch {
          if (heartbeatRef.current) {
            clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
          }
          setLockStatus('lost');
          const currentContent = store.getState().editor.article.body;
          setSavedContent(currentContent);
          setShowForcedPopup(true);
        }
      }, 15000);
    } catch {
      // Failed to force unlock
    }
  }, [slug]);

  const handleCloseForcedPopup = useCallback(() => {
    setShowForcedPopup(false);
    location.hash = `#/article/${slug}`;
  }, [slug]);

  const handleCopyContent = useCallback(() => {
    if (savedContent) {
      navigator.clipboard.writeText(savedContent).catch(() => {
        // Fallback: select text in the textarea
      });
    }
  }, [savedContent]);

  // Lock denied: show error page
  if (lockStatus === 'denied') {
    return (
      <div className='editor-page'>
        <div className='container page'>
          <div className='row'>
            <div className='col-md-10 offset-md-1 col-xs-12'>
              <div className='alert alert-danger' style={{ marginTop: '20px' }}>
                <h4>Article Locked</h4>
                <p>
                  This article is currently being edited by <strong>{lockedByUsername}</strong>.
                </p>
                <p>Please try again later, or ask them to finish editing.</p>
                {isOriginalAuthor && (
                  <button className='btn btn-danger' onClick={handleForceUnlock}>
                    Force Unlock &amp; Edit
                  </button>
                )}
              </div>
              <button className='btn btn-outline-secondary' onClick={() => (location.hash = `#/article/${slug}`)}>
                &larr; Back to Article
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Fragment>
      {/* Force unlock popup */}
      {showForcedPopup && <ForceUnlockPopup content={savedContent} onCopy={handleCopyContent} onClose={handleCloseForcedPopup} />}

      {!loading && lockStatus === 'acquired' && (
        <ArticleEditor
          onSubmit={onSubmit(slug!)}
          lockInfo={
            lockedByUsername ? { locked: true, lockedByUsername } : undefined
          }
          isOriginalAuthor={isOriginalAuthor}
          onForceUnlock={handleForceUnlock}
        />
      )}

      {loading && <div className='container page'><p>Loading article...</p></div>}
      {lockStatus === 'acquiring' && !loading && <div className='container page'><p>Acquiring edit lock...</p></div>}
    </Fragment>
  );
}

// Force unlock popup component (Optional Story)
function ForceUnlockPopup({
  content,
  onCopy,
  onClose,
}: {
  content: string | null;
  onCopy: () => void;
  onClose: () => void;
}) {
  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.5)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
      }}
    >
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: '8px',
          padding: '24px',
          maxWidth: '600px',
          width: '90%',
          maxHeight: '80vh',
          overflow: 'auto',
          boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
        }}
      >
        <h3 style={{ color: '#d9534f', marginBottom: '16px' }}>Article Lock Lost</h3>
        <p>
          The original author has forcibly unlocked and taken over editing this article.
          Your unsaved changes are shown below for backup.
        </p>

        {content && (
          <div style={{ marginBottom: '16px' }}>
            <label style={{ fontWeight: 'bold', display: 'block', marginBottom: '4px' }}>
              Your article content (for backup):
            </label>
            <textarea
              readOnly
              value={content}
              rows={8}
              style={{
                width: '100%',
                border: '1px solid #ddd',
                borderRadius: '4px',
                padding: '8px',
                fontFamily: 'monospace',
                fontSize: '13px',
              }}
            />
          </div>
        )}

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
          <button className='btn btn-outline-secondary' onClick={onCopy}>
            Copy to Clipboard
          </button>
          <button className='btn btn-primary' onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

async function _loadArticleAndLock(
  slug: string,
  setLockStatus: (s: LockStatus) => void,
  setLockedByUsername: (u: string | null) => void,
) {
  store.dispatch(initializeEditor());
  setLockStatus('acquiring');

  try {
    // Load article data
    const article = await getArticle(slug);
    const currentUser = store.getState().app.user;

    // Check if user is author or co-author
    const isAuthor = article.author.username === currentUser?.username;
    const isCoAuthor = article.coAuthors.some((ca) => ca.email === currentUser?.email);

    if (!isAuthor && !isCoAuthor) {
      location.hash = '#/';
      return;
    }

    // Load available users for co-author dropdown
    try {
      const users = await getAllUsers();
      store.dispatch(setAvailableUsers(users));
    } catch {
      // Non-critical, continue without user list
    }

    // Set original author info
    store.dispatch(
      setOriginalAuthor({
        username: article.author.username,
        isOriginalAuthor: isAuthor,
      }),
    );

    // Load article into editor
    store.dispatch(
      loadArticle({
        title: article.title,
        description: article.description,
        body: article.body,
        tagList: article.tagList,
        coAuthors: article.coAuthors.map((ca) => ca.email),
      }),
    );

    // Attempt to acquire lock
    try {
      await lockArticle(slug);
      setLockStatus('acquired');
      setLockedByUsername(null);
    } catch (error: any) {
      // Lock denied - article is locked by someone else
      const responseData = error?.response?.data;
      const lockedBy = responseData?.lockedBy;
      setLockedByUsername(lockedBy?.username || 'another user');
      setLockStatus('denied');
    }
  } catch {
    location.hash = '#/';
  }
}

function onSubmit(slug: string): (ev: React.FormEvent) => void {
  return async (ev) => {
    ev.preventDefault();

    store.dispatch(startSubmitting());
    const result = await updateArticle(slug, store.getState().editor.article);

    result.match({
      err: (errors) => store.dispatch(updateErrors(errors)),
      ok: ({ slug }) => {
        location.hash = `#/article/${slug}`;
      },
    });
  };
}
