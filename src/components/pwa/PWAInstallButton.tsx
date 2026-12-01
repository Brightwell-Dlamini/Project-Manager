import { useState } from 'react';
import { Download, Share } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Button, Modal } from '../ui/Primitives';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <Button
        type="button"
        size="sm"
        variant="secondary"
        onClick={() => void install()}
        className={compact ? 'px-2.5' : 'w-full justify-center'}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{compact ? 'Install' : 'Install SM3 Flow'}</span>
      </Button>
    );
  }

  if (isIOS) {
    return (
      <>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => setShowIOSGuide(true)}
          className={compact ? 'px-2.5' : 'w-full justify-center'}
        >
          <Share className="h-3.5 w-3.5" />
          <span>{compact ? 'Install' : 'Install on iOS'}</span>
        </Button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Install SM3 Flow on iOS"
          description="Add SM3 Flow to your iPhone or iPad Home Screen for full-screen mobile access."
          maxWidth="max-w-sm"
        >
          <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
            <li>
              1. Tap the <span className="font-semibold">Share</span> icon in your Safari toolbar.
            </li>
            <li>
              2. Scroll down and tap <span className="font-semibold">Add to Home Screen</span>.
            </li>
            <li>
              3. Tap <span className="font-semibold">Add</span> to launch SM3 Flow like a native
              app.
            </li>
          </ol>
          <div className="mt-5 flex justify-end">
            <Button type="button" onClick={() => setShowIOSGuide(false)}>
              Done
            </Button>
          </div>
        </Modal>
      </>
    );
  }

  return null;
}
