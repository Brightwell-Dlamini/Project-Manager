#!/usr/bin/env bash
# Restores FinanceView.tsx from the last good commit and adds PDF download support.
# Used by package.json "prebuild" so Vercel always builds the full UI + PDF button.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "[restore-finance] Downloading FinanceView from a43b973..."
curl -fsSL \
  "https://raw.githubusercontent.com/Brightwell-Dlamini/Project-Manager/a43b9739085b83412c0b0d6a077195e5aa7766f4/src/components/finance/FinanceView.tsx" \
  -o src/components/finance/FinanceView.tsx

python3 << 'PY'
from pathlib import Path
import re
path = Path('src/components/finance/FinanceView.tsx')
text = path.read_text()

# 1. Imports
old_imp = """import {
  Banknote,
  Check,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';"""
new_imp = """import {
  Banknote,
  Check,
  Download,
  FileText,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';"""
if old_imp not in text:
    if 'handleDownloadPdf' in text and 'apiDownload' in text:
        print(f'[restore-finance] Already patched ({len(text)} bytes)')
        raise SystemExit(0)
    raise SystemExit('Import block not found — unexpected FinanceView content')
text = text.replace(old_imp, new_imp)

# 2. Handler after handleConvert
needle = """  const handleConvert = async (id: number, targetType: 'order' | 'invoice') => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/finance/documents/${id}/convert`, {
        method: 'POST',
        body: JSON.stringify({ targetType }),
      });
      setSuccess(`Converted to ${targetType}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert');
    } finally {
      setBusy(false);
    }
  };"""
fn = needle + """

  const handleDownloadPdf = async (id: number, docNumber: string) => {
    setBusy(true);
    setError(null);
    try {
      await apiDownload(`/api/finance/documents/${id}/pdf`, `${docNumber}.pdf`);
      setSuccess('PDF downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download PDF');
    } finally {
      setBusy(false);
    }
  };"""
if needle not in text:
    raise SystemExit('handleConvert block not found')
text = text.replace(needle, fn)

# 3. PDF button before delete — regex so quote style is reliable
pat = re.compile(
    r'(\s*)<Button size="sm" variant="ghost" disabled=\{busy\} onClick=\{\(\) => void handleDeleteDocument\(doc\.id\)\}>\s*'
    r'<Trash2 className="h-3\.5 w-3\.5" />\s*'
    r'</Button>',
    re.M
)
repl = r'''\1<Button
\1  size="sm"
\1  variant="secondary"
\1  disabled={busy}
\1  onClick={() => void handleDownloadPdf(doc.id, doc.docNumber)}
\1>
\1  <Download className="h-3.5 w-3.5" />
\1  PDF
\1</Button>
\1<Button size="sm" variant="ghost" disabled={busy} onClick={() => void handleDeleteDocument(doc.id)}>
\1  <Trash2 className="h-3.5 w-3.5" />
\1</Button>'''
new_text, n = pat.subn(repl, text, count=1)
if n != 1:
    raise SystemExit(f'Delete button block not found (matches={n})')
text = new_text

path.write_text(text)
print(f'[restore-finance] Restored {path} ({len(text)} bytes) with PDF download support')
PY
