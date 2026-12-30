
import { useEffect, useRef, useState } from 'react'
import {
  AlertCircle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  File,
  FileCode2,
  Folder,
  FolderOpen,
  FolderUp,
  GitBranch,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/useAuth'
import { githubService } from '@/services/githubService'
import {
  githubPublishService,
  type GitHubPublishResponse,
} from '@/services/githubPublishService'
import { githubPublicationService } from '@/services/githubPublicationService'

interface SelectedProject {
  folderName: string
  files: File[]
  paths: string[]
  totalBytes: number
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes'

  const units = ['Bytes', 'KB', 'MB', 'GB']
  const index = Math.floor(Math.log(bytes) / Math.log(1024))
  const value = bytes / Math.pow(1024, index)

  return `${value.toFixed(index === 0 ? 0 : 2)} ${units[index]}`
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'response' in error
  ) {
    const response = error.response

    if (
      typeof response === 'object' &&
      response !== null &&
      'data' in response
    ) {
      const data = response.data

      if (
        typeof data === 'object' &&
        data !== null &&
        'error' in data &&
        typeof data.error === 'string'
      ) {
        return data.error
      }
    }
  }

  if (error instanceof Error) {
    return error.message
  }

  return 'An unexpected error occurred. Please try again.'
}

function getFileIcon(fileName: string) {
  const extension = fileName.split('.').pop()?.toLowerCase()

  const codeExtensions = [
    'js',
    'jsx',
    'ts',
    'tsx',
    'py',
    'java',
    'cpp',
    'c',
    'html',
    'css',
    'json',
    'yml',
    'yaml',
    'xml',
    'go',
    'rs',
  ]

  return extension && codeExtensions.includes(extension)
    ? FileCode2
    : File
}

export default function ProjectsPage() {
  const navigate = useNavigate()
  const { csrfToken } = useAuth()

  const folderInputRef = useRef<HTMLInputElement>(null)

  const [connectionLoading, setConnectionLoading] = useState(true)
  const [publicationLoading, setPublicationLoading] = useState(true)
  const [githubConnected, setGithubConnected] = useState(false)

  const [selectedProject, setSelectedProject] =
    useState<SelectedProject | null>(null)

  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)

  const [error, setError] = useState<string | null>(null)

  const [publishResult, setPublishResult] =
    useState<GitHubPublishResponse | null>(null)

  useEffect(() => {
    let active = true

    githubService
      .getConnectionStatus()
      .then((result) => {
        if (active) {
          setGithubConnected(result.connected)
        }
      })
      .catch(() => {
        if (active) {
          setGithubConnected(false)
        }
      })
      .finally(() => {
        if (active) {
          setConnectionLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true

    githubPublicationService
      .getLatestPublication()
      .then((result) => {
        if (active) {
          setPublishResult(result)
        }
      })
      .catch((publicationError: unknown) => {
        console.error(
          'Unable to restore the latest GitHub publication:',
         publicationError,
        )
      })
      .finally(() => {
        if (active) {
          setPublicationLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  function openFolderPicker() {
    folderInputRef.current?.click()
  }

  function handleFolderSelection(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const selectedFiles = Array.from(
      event.currentTarget.files ?? [],
    )

    event.currentTarget.value = ''

    if (selectedFiles.length === 0) return

    const firstRelativePath = selectedFiles[0].webkitRelativePath

    if (!firstRelativePath) {
      setError(
        'The selected folder paths could not be read. Please select the folder again.',
      )
      return
    }

    const folderName = firstRelativePath.split('/')[0]

    const paths = selectedFiles.map((file) => {
      const relativePath = file.webkitRelativePath

      return relativePath
        .split('/')
        .slice(1)
        .join('/')
    })

    if (
      paths.some(
        (path) =>
          !path ||
          path.startsWith('/') ||
          path.includes('\\') ||
          path.split('/').some(
            (part) => part === '.' || part === '..',
          ),
      )
    ) {
      setError('The selected folder contains an invalid file path.')
      return
    }

    const totalBytes = selectedFiles.reduce(
      (total, file) => total + file.size,
      0,
    )

    setSelectedProject({
      folderName,
      files: selectedFiles,
      paths,
      totalBytes,
    })

    setPublishResult(null)
    setError(null)
    setUploadProgress(0)
  }

  function clearSelection() {
    if (isUploading) return

    setSelectedProject(null)
    setPublishResult(null)
    setError(null)
    setUploadProgress(0)
  }

  async function handlePublish() {
    if (!selectedProject || isUploading) return

    if (!csrfToken) {
      setError(
        'Your CloudForge session is not ready. Please refresh the page and try again.',
      )
      return
    }

    if (!githubConnected) {
      setError(
        'Connect your GitHub account before publishing a project.',
      )
      return
    }

    setIsUploading(true)
    setUploadProgress(0)
    setError(null)
    setPublishResult(null)

    try {
      const result = await githubPublishService.publishFolder({
        folderName: selectedProject.folderName,
        files: selectedProject.files,
        paths: selectedProject.paths,
        csrfToken,
        onProgress: setUploadProgress,
      })

      setPublishResult(result)
      setUploadProgress(100)
    } catch (uploadError: unknown) {
      setError(getErrorMessage(uploadError))
    } finally {
      setIsUploading(false)
    }
  }

  const visibleFiles = selectedProject?.files.slice(0, 6) ?? []

  return (
    <div className="mx-auto w-full max-w-[1600px] space-y-8">
      <section className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-500" />
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Source management
            </p>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Projects
          </h1>

          <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
            Bring your local project into CloudForge and publish
            it automatically to your GitHub account.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => navigate('/settings')}
        >
          <Settings className="size-4" />
          GitHub settings
        </Button>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
              <Folder className="size-5" />
            </div>
            <div>
              <p className="text-sm font-medium">Local project</p>
              <p className="text-xs text-muted-foreground">
                Select a project folder
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-sky-500/10 p-2.5 text-sky-500">
              <GitBranch className="size-5" />
            </div>
            <div>
              <p className="text-sm font-medium">Automatic GitHub setup</p>
              <p className="text-xs text-muted-foreground">
                Repository and branch creation
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-500/10 p-2.5 text-emerald-500">
              <CloudUpload className="size-5" />
            </div>
            <div>
              <p className="text-sm font-medium">Source publication</p>
              <p className="text-xs text-muted-foreground">
                Files pushed to GitHub
              </p>
            </div>
          </div>
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="border-b border-border p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FolderUp className="size-5" />
            </div>

            <div>
              <h2 className="font-semibold">Upload project folder</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Select your complete project directory from your computer.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-6 p-5 sm:p-6">
          <input
            ref={(element) => {
              folderInputRef.current = element

              if (element) {
                element.setAttribute('webkitdirectory', '')
                element.setAttribute('directory', '')
              }
            }}
            type="file"
            multiple
            className="hidden"
            onChange={handleFolderSelection}
          />

          {publicationLoading && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-5 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Restoring your latest publication...
            </div>
          )}

          {!publicationLoading && !selectedProject && !publishResult && (
            <button
              type="button"
              onClick={openFolderPicker}
              disabled={connectionLoading || !githubConnected}
              className="flex min-h-64 w-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/20 px-5 py-10 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <CloudUpload className="size-8" />
              </div>

              <h3 className="mt-5 text-base font-semibold">
                Choose a project folder
              </h3>

              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                Browse your computer and select the folder containing
                your source code, configuration files and project assets.
              </p>

              <span className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground">
                <FolderOpen className="size-4" />
                Select folder
              </span>

              <p className="mt-4 text-xs text-muted-foreground">
                Your folder structure and relative file paths will be preserved.
              </p>
            </button>
          )}

          {connectionLoading && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              Checking GitHub connection...
            </div>
          )}

          {!connectionLoading && !githubConnected && (
            <div className="flex flex-col gap-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-500" />

                <div>
                  <p className="font-medium">
                    GitHub account not connected
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Connect your GitHub account before uploading and publishing
                    a project.
                  </p>
                </div>
              </div>

              <Button onClick={() => navigate('/settings')}>
                <GitBranch className="size-4" />
                Connect GitHub
              </Button>
            </div>
          )}

          {selectedProject && !publishResult && (
            <div className="space-y-5">
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/20 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Folder className="size-6" />
                  </div>

                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">
                      {selectedProject.folderName}
                    </h3>

                    <p className="mt-1 text-xs text-muted-foreground">
                      {selectedProject.files.length} files
                      {' · '}
                      {formatBytes(selectedProject.totalBytes)}
                    </p>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={openFolderPicker}
                  disabled={isUploading}
                >
                  <RefreshCw className="size-4" />
                  Change folder
                </Button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    Project files
                  </h3>

                  <span className="text-xs text-muted-foreground">
                    {selectedProject.files.length} total
                  </span>
                </div>

                <div className="divide-y divide-border rounded-lg border border-border">
                  {visibleFiles.map((file, index) => {
                    const Icon = getFileIcon(file.name)

                    return (
                      <div
                        key={`${selectedProject.paths[index]}-${index}`}
                        className="flex min-w-0 items-center gap-3 px-3 py-3"
                      >
                        <div className="rounded-md bg-muted p-2">
                          <Icon className="size-4 text-muted-foreground" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">
                            {file.name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {selectedProject.paths[index]}
                          </p>
                        </div>

                        <span className="shrink-0 text-xs text-muted-foreground">
                          {formatBytes(file.size)}
                        </span>
                      </div>
                    )
                  })}

                  {selectedProject.files.length > visibleFiles.length && (
                    <p className="px-3 py-3 text-center text-xs text-muted-foreground">
                      And {selectedProject.files.length - visibleFiles.length}{' '}
                      more files
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/20 p-4 sm:flex-row sm:items-center">
                <ShieldCheck className="size-5 shrink-0 text-emerald-500" />

                <div>
                  <p className="text-sm font-medium">
                    Automatic private repository creation
                  </p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    CloudForge will create a private GitHub repository,
                    create its dedicated branch and publish your files.
                  </p>
                </div>
              </div>

              {isUploading && (
                <div className="space-y-2 rounded-lg border border-border p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium">
                      Uploading project files
                    </span>
                    <span className="text-sm tabular-nums text-muted-foreground">
                      {uploadProgress}%
                    </span>
                  </div>

                  <div className="h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>

                  <p className="text-xs text-muted-foreground">
                    Sending files to CloudForge. Repository creation and
                    publication will follow.
                  </p>
                </div>
              )}

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button
                  variant="outline"
                  onClick={clearSelection}
                  disabled={isUploading}
                >
                  <X className="size-4" />
                  Clear selection
                </Button>

                <Button
                  onClick={handlePublish}
                  disabled={isUploading || !githubConnected}
                >
                  {isUploading ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Upload className="size-4" />
                  )}

                  {isUploading
                    ? 'Publishing project...'
                    : 'Publish to GitHub'}
                </Button>
              </div>
            </div>
          )}

          {error && (
            <div
              className="flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-destructive"
              role="alert"
            >
              <AlertCircle className="mt-0.5 size-5 shrink-0" />

              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  Project publication failed
                </p>
                <p className="mt-1 break-words text-sm">
                  {error}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setError(null)}
                className="rounded-md p-1 transition-colors hover:bg-destructive/10"
                aria-label="Dismiss error"
              >
                <X className="size-4" />
              </button>
            </div>
          )}

          {publishResult && (
            <div className="space-y-5">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
                <div className="flex items-start gap-3">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-500">
                    <CheckCircle2 className="size-6" />
                  </div>

                  <div>
                    <h3 className="font-semibold text-emerald-600 dark:text-emerald-400">
                      Project published successfully!
                    </h3>

                    <p className="mt-1 text-sm text-muted-foreground">
                      CloudForge created your GitHub repository and
                      published the project files.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/20 p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted">
                      <GitBranch className="size-5" />
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">
                        GitHub repository
                      </p>
                      <h3 className="truncate font-semibold">
                        {publishResult.repository.full_name}
                      </h3>
                    </div>
                  </div>

                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <LockKeyhole className="size-3.5" />
                    Private repository
                  </span>
                </div>

                <div className="mt-5 grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Published files
                    </p>
                    <p className="mt-1 text-lg font-semibold tabular-nums">
                      {publishResult.publication.files_published}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-muted-foreground">
                      CloudForge branch
                    </p>
                    <p className="mt-1 break-all text-sm font-medium">
                      {publishResult.publication.branch}
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">
                      Commit
                    </p>
                    <p className="mt-1 break-all font-mono text-xs">
                      {publishResult.publication.commit.sha}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                  <a
                    href={publishResult.repository.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    Open GitHub repository
                    <ExternalLink className="size-4" />
                  </a>

                  <a
                    href={publishResult.publication.branch_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted"
                  >
                    View published branch
                    <GitBranch className="size-4" />
                  </a>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  onClick={() => {
                    setSelectedProject(null)
                    setPublishResult(null)
                    setUploadProgress(0)
                    setError(null)
                  }}
                >
                  <FolderUp className="size-4" />
                  Upload another project
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
