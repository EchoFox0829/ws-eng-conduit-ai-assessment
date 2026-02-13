import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { store } from '../../state/store';
import { useStore } from '../../state/storeHooks';
import { buildGenericFormField } from '../../types/genericFormField';
import { ContainerPage } from '../ContainerPage/ContainerPage';
import { GenericForm } from '../GenericForm/GenericForm';
import { addCoAuthor, addTag, EditorState, removeCoAuthor, removeTag, updateField } from './ArticleEditor.slice';
import { CoAuthorInfo } from '../../types/article';

export function ArticleEditor({
  onSubmit,
  lockInfo,
  isOriginalAuthor,
  onForceUnlock,
}: {
  onSubmit: (ev: React.FormEvent) => void;
  lockInfo?: { locked: boolean; lockedByUsername: string | null } | null;
  isOriginalAuthor?: boolean;
  onForceUnlock?: () => void;
}) {
  const { article, submitting, tag, errors, availableUsers } = useStore(({ editor }) => editor);

  return (
    <div className='editor-page'>
      <ContainerPage>
        <div className='col-md-10 offset-md-1 col-xs-12'>
          {/* Lock status banner */}
          {lockInfo && lockInfo.locked && lockInfo.lockedByUsername && (
            <div
              className='alert alert-warning'
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
            >
              <span>
                <i className='ion-locked'></i> This article is currently being edited by{' '}
                <strong>{lockInfo.lockedByUsername}</strong>.
              </span>
              {isOriginalAuthor && onForceUnlock && (
                <button className='btn btn-sm btn-danger' onClick={onForceUnlock} style={{ marginLeft: '10px' }}>
                  Force Unlock
                </button>
              )}
            </div>
          )}

          <GenericForm
            formObject={{ ...article, tag } as unknown as Record<string, string | null>}
            disabled={submitting}
            errors={errors}
            onChange={onUpdateField}
            onSubmit={onSubmit}
            submitButtonText='Publish Article'
            onAddItemToList={onAddTag}
            onRemoveListItem={onRemoveTag}
            fields={[
              buildGenericFormField({ name: 'title', placeholder: 'Article Title' }),
              buildGenericFormField({ name: 'description', placeholder: "What's this article about?", lg: false }),
              buildGenericFormField({
                name: 'body',
                placeholder: 'Write your article (in markdown)',
                fieldType: 'textarea',
                rows: 8,
                lg: false,
              }),
              buildGenericFormField({
                name: 'tag',
                placeholder: 'Enter the tag name and press enter',
                listName: 'tagList',
                fieldType: 'list',
                lg: false,
              }),
            ]}
          />

          {/* Co-Authors Multi-Select */}
          <CoAuthorSelect
            availableUsers={availableUsers}
            selectedEmails={article.coAuthors}
            disabled={submitting}
          />
        </div>
      </ContainerPage>
    </div>
  );
}

function CoAuthorSelect({
  availableUsers,
  selectedEmails,
  disabled,
}: {
  availableUsers: CoAuthorInfo[];
  selectedEmails: string[];
  disabled: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentUser = store.getState().app.user;
  const filteredUsers = availableUsers.filter(
    (u) =>
      u.email !== currentUser?.email &&
      (u.username.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase())),
  );

  const toggleUser = useCallback(
    (email: string) => {
      if (disabled) return;
      if (selectedEmails.includes(email)) {
        store.dispatch(removeCoAuthor(email));
      } else {
        store.dispatch(addCoAuthor(email));
      }
    },
    [selectedEmails, disabled],
  );

  return (
    <fieldset className='form-group' style={{ marginTop: '0px' }}>
      <label style={{ fontWeight: 'bold', marginBottom: '5px', display: 'block' }}>Co-Authors</label>

      {/* Selected co-authors as chips */}
      {selectedEmails.length > 0 && (
        <div className='tag-list' style={{ marginBottom: '8px' }}>
          {selectedEmails.map((email) => {
            const user = availableUsers.find((u) => u.email === email);
            return (
              <span
                key={email}
                className='tag-default tag-pill'
                onClick={() => !disabled && store.dispatch(removeCoAuthor(email))}
                style={{ cursor: disabled ? 'default' : 'pointer' }}
              >
                <i className='ion-close-round'></i>
                {user ? `${user.username} (${email})` : email}
              </span>
            );
          })}
        </div>
      )}

      {/* Dropdown */}
      <div ref={dropdownRef} style={{ position: 'relative' }}>
        <input
          className='form-control'
          placeholder='Search and select co-authors...'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onFocus={() => setIsOpen(true)}
          disabled={disabled}
        />

        {isOpen && filteredUsers.length > 0 && (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              maxHeight: '200px',
              overflowY: 'auto',
              backgroundColor: '#fff',
              border: '1px solid #ddd',
              borderRadius: '0 0 4px 4px',
              zIndex: 1000,
              boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
            }}
          >
            {filteredUsers.map((user) => (
              <div
                key={user.email}
                onClick={() => toggleUser(user.email)}
                style={{
                  padding: '8px 12px',
                  cursor: 'pointer',
                  backgroundColor: selectedEmails.includes(user.email) ? '#e8f5e9' : '#fff',
                  borderBottom: '1px solid #f0f0f0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
                onMouseEnter={(e) => {
                  if (!selectedEmails.includes(user.email)) {
                    (e.target as HTMLElement).style.backgroundColor = '#f5f5f5';
                  }
                }}
                onMouseLeave={(e) => {
                  (e.target as HTMLElement).style.backgroundColor = selectedEmails.includes(user.email)
                    ? '#e8f5e9'
                    : '#fff';
                }}
              >
                <input
                  type='checkbox'
                  checked={selectedEmails.includes(user.email)}
                  readOnly
                  style={{ marginRight: '4px' }}
                />
                <span>
                  <strong>{user.username}</strong>{' '}
                  <span style={{ color: '#999', fontSize: '0.9em' }}>({user.email})</span>
                </span>
              </div>
            ))}
          </div>
        )}

        {isOpen && filteredUsers.length === 0 && search && (
          <div
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              padding: '8px 12px',
              backgroundColor: '#fff',
              border: '1px solid #ddd',
              borderRadius: '0 0 4px 4px',
              zIndex: 1000,
              color: '#999',
            }}
          >
            No users found
          </div>
        )}
      </div>
    </fieldset>
  );
}

function onUpdateField(name: string, value: string) {
  store.dispatch(updateField({ name: name as keyof EditorState['article'], value }));
}

function onAddTag() {
  store.dispatch(addTag());
}

function onRemoveTag(_: string, index: number) {
  store.dispatch(removeTag(index));
}
