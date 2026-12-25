import React, { useState } from 'react';
import type { GuidedOmrSessionState, OmrScoreResult } from '../types/omr.ts';
import { SAMPLE_SHEETS } from '../utils/sampleSheets.ts';
import {
  convertImageFileToPngDataUrl,
  rasterizePdfPageToPng,
} from '../utils/pdfRasterizer.ts';
import { useUiLanguage } from '../context/UiLanguageContext.tsx';
import { getWorkbenchStrings } from '../utils/i18n.ts';
import { GuidedOmrWorkspace } from './GuidedOmrWorkspace.tsx';

interface OmrScannerViewProps {
  headerEndSlot?: React.ReactNode;
  topBanner?: React.ReactNode;
  onScoreRecognized?: (score: OmrScoreResult) => void;
}

export interface RasterizedPdfPagePayload {
  dataUrl: string;
  pageCount: number;
  pageNumber: number;
  filename: string;
}

export const OmrScannerView: React.FC<OmrScannerViewProps> = ({
  headerEndSlot,
  topBanner,
  onScoreRecognized,
}) => {
  const uiLanguage = useUiLanguage();
  const wt = getWorkbenchStrings(uiLanguage);
  const [sourceMimeType, setSourceMimeType] = useState<string | null>(null);
  const [sourceFilename, setSourceFilename] = useState<string | null>(null);
  const [sourceBase64, setSourceBase64] = useState<string | null>(null);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [pdfPageCount, setPdfPageCount] = useState(1);

  const [isSourceLoading, setIsSourceLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);

  const clearSource = () => {
    setSourceBase64(null);
    setSourceMimeType(null);
    setSourceFilename(null);
    setPdfFile(null);
    setPdfPage(1);
    setPdfPageCount(1);
    setSourceError(null);
  };

  const initializeGuidedSession = async (override?: {
    fileBase64: string;
    mimeType: string;
    filename: string;
  }): Promise<GuidedOmrSessionState> => {
    const fileBase64 = override?.fileBase64 ?? sourceBase64;
    const mimeType = override?.mimeType ?? sourceMimeType;
    const filename = override?.filename ?? sourceFilename;
    if (!fileBase64 || !mimeType || !filename) {
      throw new Error(wt.selectFileFirstError);
    }
    const response = await fetch('/api/omr/guided/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileBase64,
        mimeType,
        filename,
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(
        data?.error || (uiLanguage === 'de' ? `HTTP-Fehler ${response.status}` : `HTTP error ${response.status}`)
      );
    }
    return data as GuidedOmrSessionState;
  };

  const loadPdfPage = async (file: File, pageNum: number): Promise<RasterizedPdfPagePayload | null> => {
    setIsSourceLoading(true);
    setSourceError(null);
    try {
      const raster = await rasterizePdfPageToPng(file, pageNum, 2.4);
      const filename = `${file.name} (S. ${raster.pageNumber}/${raster.pageCount})`;
      setPdfPage(raster.pageNumber);
      setPdfPageCount(raster.pageCount);
      setSourceMimeType('image/png');
      setSourceFilename(filename);
      setSourceBase64(raster.dataUrl);
      return {
        dataUrl: raster.dataUrl,
        pageCount: raster.pageCount,
        pageNumber: raster.pageNumber,
        filename,
      };
    } catch (err) {
      setSourceError(
        err instanceof Error ? err.message : wt.pdfRasterError
      );
      return null;
    } finally {
      setIsSourceLoading(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      setSourceError(wt.unsupportedFileError);
      return;
    }

    setIsSourceLoading(true);
    setSourceError(null);

    try {
      if (file.type === 'application/pdf') {
        setPdfFile(file);
        await loadPdfPage(file, 1);
        return;
      }

      setPdfFile(null);
      setPdfPage(1);
      setPdfPageCount(1);

      if (file.type === 'image/webp') {
        const pngDataUrl = await convertImageFileToPngDataUrl(file);
        setSourceMimeType('image/png');
        setSourceFilename(file.name);
        setSourceBase64(pngDataUrl);
        setIsSourceLoading(false);
        return;
      }

      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () =>
          reject(
            new Error(
              uiLanguage === 'de' ? 'Datei konnte nicht gelesen werden.' : 'Could not read file.'
            )
          );
        reader.readAsDataURL(file);
      });
      setSourceMimeType(file.type);
      setSourceFilename(file.name);
      setSourceBase64(dataUrl);
      setIsSourceLoading(false);
    } catch (err) {
      setIsSourceLoading(false);
      setSourceError(
        err instanceof Error
          ? err.message
          : uiLanguage === 'de'
            ? 'Lokale Dateivorbereitung fehlgeschlagen.'
            : 'Local file preparation failed.'
      );
    }
  };

  const handleSampleClick = (sampleId: string) => {
    const sample = SAMPLE_SHEETS.find((s) => s.id === sampleId);
    if (!sample) return;
    setSourceError(null);
    setPdfFile(null);
    setPdfPage(1);
    setPdfPageCount(1);
    const pngUrl = sample.renderToPngDataUrl();
    setSourceMimeType('image/png');
    setSourceFilename(sample.filename);
    setSourceBase64(pngUrl);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col w-full overflow-hidden">
      {/* Guided 15-Step Interactive Workflow */}
      <GuidedOmrWorkspace
        headerEndSlot={headerEndSlot}
        topBanner={topBanner}
        sourceBase64={sourceBase64}
        sourceMimeType={sourceMimeType}
        sourceFilename={sourceFilename}
        pdfFile={pdfFile}
        pdfPage={pdfPage}
        pdfPageCount={pdfPageCount}
        isSourceLoading={isSourceLoading}
        sourceError={sourceError}
        onSelectFile={handleFileSelected}
        onSelectSample={handleSampleClick}
        onChangePdfPage={(page) => {
          if (pdfFile) loadPdfPage(pdfFile, page);
        }}
        onRasterizePdfPage={async (page) => {
          if (!pdfFile) {
            throw new Error(
              uiLanguage === 'en'
                ? 'No active PDF file loaded.'
                : 'Keine aktive PDF-Datei geladen.'
            );
          }
          const raster = await loadPdfPage(pdfFile, page);
          if (!raster) {
            throw new Error(
              uiLanguage === 'en'
                ? `PDF page ${page} could not be rasterized.`
                : `PDF-Seite ${page} konnte nicht gerastert werden.`
            );
          }
          return raster;
        }}
        onSyncActivePageSource={(payload) => {
          setPdfPage(payload.pdfPage);
          setSourceBase64(payload.sourceBase64);
          setSourceMimeType(payload.sourceMimeType);
          setSourceFilename(payload.sourceFilename);
        }}
        onInitializeSession={initializeGuidedSession}
        onScoreConfirmed={(finalScore) => {
          onScoreRecognized?.(finalScore);
        }}
        onClearScore={() => {
          // Score state now lives directly in Step 13 inside GuidedOmrWorkspace
        }}
        onClearSource={clearSource}
      />
    </div>
  );
};
