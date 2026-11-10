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
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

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

  const replacePreview = (file: File | null) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    if (!file) {
      setPreviewUrl(null);
      setPendingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const nextPreview = URL.createObjectURL(file);
    previewUrlRef.current = nextPreview;
    setPreviewUrl(nextPreview);
    setPendingFile(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      setError(t('user.avatarInvalidType'));
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError(t('user.avatarTooLarge'));
      return;
    }
    setError(null);
    replacePreview(file);
  };

  const handleSave = async () => {
    if (!pendingFile) return;
    setSaving(true);
    setError(null);
    const previousPreview = previewUrlRef.current;
    try {
      await dispatch(updateProfileAvatar(pendingFile)).unwrap();
      setPendingFile(null);
      previewUrlRef.current = null;
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (previousPreview) {
        window.setTimeout(() => URL.revokeObjectURL(previousPreview), 1500);
      }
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
        className="relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
        aria-label={t('user.changeAvatar')}
        disabled={saving}
      >
        <Avatar key={displaySrc} className="h-16 w-16 border-2 border-white shadow-sm">
          <AvatarImage src={displaySrc} alt={displayName} />
          <AvatarFallback className="bg-primary/20 text-sm font-semibold text-primary">
            {avatarFallback}
          </AvatarFallback>
        </Avatar>
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-white bg-foreground text-background shadow-sm">
          <Camera className="h-3 w-3" strokeWidth={2} />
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
              replacePreview(null);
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
