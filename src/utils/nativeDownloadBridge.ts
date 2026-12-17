interface TerraGestNativePdfBridge {
  saveAndOpenFile?: (base64Data: string, fileName: string, mimeType: string) => void;
  saveAndOpenPdf?: (base64Data: string, fileName: string) => void;
}

declare global {
  interface Window {
    TerraGestPdf?: TerraGestNativePdfBridge;
    __terragestDownloadBridgeInstalled?: boolean;
  }
}

function inferMimeType(fileName: string, blobType?: string): string {
  if (blobType && blobType !== 'application/octet-stream') return blobType;
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.xlsx')) return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.csv')) return 'text/csv';
  return 'application/octet-stream';
}

function enviarParaBridgeNativa(dataUrl: string, fileName: string, mime: string): void {
  const bridge = window.TerraGestPdf;
  if (!bridge) return;
  if (typeof bridge.saveAndOpenFile === 'function') {
    bridge.saveAndOpenFile(dataUrl, fileName, mime);
  } else if (typeof bridge.saveAndOpenPdf === 'function') {
    bridge.saveAndOpenPdf(dataUrl, fileName);
  }
}

/**
 * Intercepta downloads via <a download href="blob:..."> ou data: (usados pelo jsPDF e XLSX)
 * quando rodando dentro do APK Android, salvando em Downloads/TerraGest e abrindo nativamente.
 */
export function instalarPonteDownloadNativoApk(): void {
  if (typeof window === 'undefined' || window.__terragestDownloadBridgeInstalled) return;
  if (!window.TerraGestPdf) return;

  window.__terragestDownloadBridgeInstalled = true;
  const originalClick = HTMLAnchorElement.prototype.click;

  HTMLAnchorElement.prototype.click = function patchedClick(this: HTMLAnchorElement) {
    const href = this.getAttribute('href') || this.href || '';
    const downloadAttr = this.getAttribute('download') || this.download || '';
    const isBlobOrData = href.startsWith('blob:') || href.startsWith('data:');

    if (window.TerraGestPdf && isBlobOrData && (downloadAttr || href.startsWith('blob:'))) {
      const fileName = downloadAttr || `TerraGest_${Date.now()}.pdf`;
      if (href.startsWith('data:')) {
        enviarParaBridgeNativa(href, fileName, inferMimeType(fileName));
        return;
      }

      fetch(href)
        .then((r) => r.blob())
        .then((blob) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              enviarParaBridgeNativa(reader.result, fileName, inferMimeType(fileName, blob.type));
            }
          };
          reader.readAsDataURL(blob);
        })
        .catch(() => originalClick.call(this));
      return;
    }

    return originalClick.call(this);
  };
}
