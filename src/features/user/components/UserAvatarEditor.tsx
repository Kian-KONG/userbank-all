import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { APP_USER_AVATAR_SRC } from '@/constants';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { selectProfile } from '@/features/auth/model/auth-selectors';
import { updateProfileAvatar } from '@/features/auth/model/auth-thunks';
import { getErrorMessage } from '@/lib/errors';

const AVATAR_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';

export function UserAvatarEditor() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const profile = useAppSelector(selectProfile);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName =
    profile?.name ?? profile?.username ?? profile?.email ?? t('user.anonymous');
  const avatarFallback = displayName.slice(0, 2).toUpperCase();
  const savedSrc = profile?.picture ?? APP_USER_AVATAR_SRC;
  const displaySrc = previewUrl ?? savedSrc;
  const dirty = pendingFile !== null;

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const clearPending = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
    setPendingFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextPreview = URL.createObjectURL(file);
    previewUrlRef.current = nextPreview;
    setPreviewUrl(nextPreview);
    setPendingFile(file);
  };

  const handleSave = async () => {
    if (!pendingFile) return;
    setSaving(true);
    setError(null);
    try {
      await dispatch(updateProfileAvatar(pendingFile)).unwrap();
      clearPending();
    } catch (err) {
      setError(getErrorMessage(err, t('user.avatarUploadFailed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="group relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        aria-label={t('user.changeAvatar')}
        disabled={saving}
      >
        <Avatar className="h-16 w-16 border-2 border-white shadow-sm">
          <AvatarImage key={displaySrc} src={displaySrc} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-sm font-semibold text-primary">
            {avatarFallback}
          </AvatarFallback>
        </Avatar>
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          <Camera className="h-4 w-4 text-white" strokeWidth={1.75} />
        </span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept={AVATAR_ACCEPT}
        onChange={handleFileChange}
        className="hidden"
      />
      {dirty ? (
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" onClick={() => { void handleSave(); }} disabled={saving}>
            {saving ? t('common.saving') : t('common.save')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setError(null);
              clearPending();
            }}
            disabled={saving}
          >
            {t('common.cancel')}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
        >
          {t('user.changeAvatar')}
        </Button>
      )}
      {error && (
        <p className="max-w-[16rem] text-center text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
