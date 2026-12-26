import { useState, useCallback } from 'react';
import { useDropzone, type FileRejection } from 'react-dropzone';
import { Upload, X, FileText, Check, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { documentTypeLabels } from '@/lib/validations/kyb';

/**
 * A document's type is the per-market CODE, which is `string` and not `KYBDocumentType`.
 *
 * It was typed as the Prisma enum, which was true only while every market's documents happened
 * to be enum members. The backend's three-layer model (code / category / role) exists precisely
 * so a new market reuses a GENERIC enum member and carries its own code — `NG_NAICOM_LICENSE`
 * stored as `OTHER` — so a code is not an enum value and narrowing it here would make a new
 * market's checklist a type error in the one component that has to render it.
 */
type DocumentCode = string;

interface UploadedDocument {
  file: File;
  type: DocumentCode;
  preview?: string;
}

interface KYBDocumentUploadProps {
  documents: UploadedDocument[];
  onDocumentsChange: (documents: UploadedDocument[]) => void;
  requiredTypes?: DocumentCode[];
  /** Doc codes already on file from a previous submission — shown as satisfied; uploading replaces them. */
  satisfiedTypes?: DocumentCode[];
  /** Per-market labels from the backend checklist; falls back to documentTypeLabels. */
  labels?: Record<string, string>;
  maxFileSize?: number;
  disabled?: boolean;
}

const ACCEPTED_FILE_TYPES = {
  'application/pdf': ['.pdf'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
};

const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

export function KYBDocumentUpload({
  documents,
  onDocumentsChange,
  requiredTypes = ['BUSINESS_REGISTRATION', 'TAX_CERTIFICATE'],
  satisfiedTypes = [],
  labels = {},
  maxFileSize = 5 * 1024 * 1024,
  disabled = false,
}: KYBDocumentUploadProps) {
  const [error, setError] = useState<string | null>(null);
  const [activeType, setActiveType] = useState<DocumentCode | null>(null);

  const onDrop = useCallback(
    (acceptedFiles: File[], rejectedFiles: FileRejection[]) => {
      setError(null);

      if (rejectedFiles.length > 0) {
        const errors = rejectedFiles.map(f => f.errors[0]?.message).join(', ');
        setError(errors || 'Invalid file');
        return;
      }

      if (acceptedFiles.length > 0 && activeType) {
        const file = acceptedFiles[0];

        if (file.size > maxFileSize) {
          setError(`File size must be less than ${formatFileSize(maxFileSize)}`);
          return;
        }

        // Remove existing document of the same type
        const filtered = documents.filter(d => d.type !== activeType);

        // Create preview for images
        let preview: string | undefined;
        if (file.type.startsWith('image/')) {
          preview = URL.createObjectURL(file);
        }

        onDocumentsChange([...filtered, { file, type: activeType, preview }]);
        setActiveType(null);
      }
    },
    [activeType, documents, maxFileSize, onDocumentsChange]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPTED_FILE_TYPES,
    maxFiles: 1,
    disabled: disabled || !activeType,
  });

  const removeDocument = (type: DocumentCode) => {
    const doc = documents.find(d => d.type === type);
    if (doc?.preview) {
      URL.revokeObjectURL(doc.preview);
    }
    onDocumentsChange(documents.filter(d => d.type !== type));
  };

  const getDocumentForType = (type: DocumentCode) => {
    return documents.find(d => d.type === type);
  };

  return (
    <div className="space-y-4">
      {requiredTypes.map(type => {
        const doc = getDocumentForType(type);
        const isUploading = activeType === type;
        const onFile = satisfiedTypes.includes(type);

        return (
          <Card
            key={type}
            className={cn(
              'transition-colors',
              isUploading && 'ring-2 ring-primary',
              (doc || onFile) && 'border-success/50 bg-success/5'
            )}
          >
            <CardContent className="p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                <div className="min-w-0 flex-1">
                  <h4 className="font-medium">{labels[type] ?? documentTypeLabels[type] ?? type}</h4>
                  <p className="text-sm text-muted-foreground">
                    {onFile && !doc
                      ? 'Already on file — upload again to replace it'
                      : `PDF, JPEG, or PNG up to ${formatFileSize(maxFileSize)}`}
                  </p>
                </div>

                {doc ? (
                  <div className="flex items-center gap-2">
                    <div className="flex min-w-0 items-center gap-2 rounded-md bg-muted px-3 py-2">
                      <FileText className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate text-sm" title={doc.file.name}>{doc.file.name}</span>
                      <span className="text-xs text-muted-foreground">
                        ({formatFileSize(doc.file.size)})
                      </span>
                      <Check className="h-4 w-4 text-success" aria-hidden="true" />
                    </div>
                    {!disabled && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Remove document"
                        onClick={() => removeDocument(type)}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setActiveType(type)}
                    disabled={disabled}
                  >
                    <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                    Upload
                  </Button>
                )}
              </div>

              {isUploading && (
                <div
                  {...getRootProps()}
                  className={cn(
                    'mt-4 rounded-lg border-2 border-dashed p-6 text-center transition-colors',
                    isDragActive
                      ? 'border-primary bg-primary/5'
                      : 'border-muted-foreground/25 hover:border-muted-foreground/50'
                  )}
                >
                  <input {...getInputProps()} />
                  <Upload className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
                  <p className="mt-2 text-sm text-muted-foreground">
                    {isDragActive
                      ? 'Drop the file here...'
                      : 'Drag & drop a file here, or click to select'}
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveType(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      {error && (
        <div className="flex items-center gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          {error}
        </div>
      )}

      {/* Summary: a required doc counts when uploaded now or already on file. */}
      <div className="text-sm text-muted-foreground">
        {requiredTypes.filter(t => getDocumentForType(t) || satisfiedTypes.includes(t)).length} of{' '}
        {requiredTypes.length} required documents provided
      </div>
    </div>
  );
}
