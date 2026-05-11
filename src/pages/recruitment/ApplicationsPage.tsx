import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { PencilIcon, DocumentTextIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline'
import { applicationsApi } from '../../api/applications'
import { resumesApi } from '../../api/resumes'
import type { ApplicationResponse, ResumeResponse } from '../../types'
import { usePermissions } from '../../hooks/usePermissions'
import PageHeader from '../../components/common/PageHeader'
import Select from '../../components/common/Select'
import Modal from '../../components/common/Modal'
import Button from '../../components/common/Button'
import StatusBadge from '../../components/common/StatusBadge'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import SearchBar from '../../components/common/SearchBar'
import Pagination from '../../components/common/Pagination'
import { format } from 'date-fns'

export default function ApplicationsPage() {
  const { can } = usePermissions()
  const [applications, setApplications] = useState<ApplicationResponse[]>([])
  const [totalPages, setTotalPages] = useState(1)
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [editApp, setEditApp] = useState<ApplicationResponse | null>(null)
  const [saving, setSaving] = useState(false)

  const [resumeApp, setResumeApp] = useState<ApplicationResponse | null>(null)
  const [resume, setResume] = useState<ResumeResponse | null>(null)
  const [resumeLoading, setResumeLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)

  const { register, handleSubmit, reset } = useForm<{ status: string }>()

  const load = async () => {
    setLoading(true)
    try {
      const res = await applicationsApi.getAll({ status: statusFilter || undefined, page, pageSize: 10 })
      setApplications(res.data ?? [])
      setTotalPages(res.totalPages ?? 1)
      setTotalCount(res.totalCount ?? 0)
    } catch { toast.error('Failed to load applications') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [page, statusFilter])
  useEffect(() => { if (editApp) reset({ status: 'Rejected' }) }, [editApp, reset])

  const onUpdateStatus = async (data: { status: string }) => {
    if (!editApp) return
    setSaving(true)
    try {
      await applicationsApi.update(editApp.applicationID, { status: data.status as ApplicationResponse['status'] })
      toast.success('Application rejected')
      setEditApp(null)
      load()
    } catch { toast.error('Failed to update status') }
    finally { setSaving(false) }
  }

  const openResumeViewer = async (app: ApplicationResponse) => {
    setResumeApp(app)
    setResume(null)
    setResumeLoading(true)
    try {
      const list = await resumesApi.getByCandidate(app.candidateID)
      const resumes = Array.isArray(list) ? list : []
      setResume(resumes[0] ?? null)
    } catch {
      setResume(null)
    } finally {
      setResumeLoading(false)
    }
  }

  const onDownload = async () => {
    if (!resume) return
    setDownloading(true)
    try {
      const blob = await resumesApi.download(resume.resumeID)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = resume.fileURI.split('/').pop() ?? 'resume'
      a.click()
      URL.revokeObjectURL(url)
    } catch { toast.error('Failed to download resume') }
    finally { setDownloading(false) }
  }

  // Pipeline statuses — set automatically, no manual action possible
  const isPipelineLocked = (status: ApplicationResponse['status']) =>
    status === 'Reviewed' ||
    status === 'Interview' ||
    status === 'Accepted' ||
    status === 'Rejected'

  // Only Submitted and Pending can be manually rejected
  const canManuallyReject = (status: ApplicationResponse['status']) =>
    status === 'Submitted' || status === 'Pending'

  const filtered = applications.filter((a) =>
    !search ||
    a.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    a.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  const pipelineLabel = (status: ApplicationResponse['status']) => {
    switch (status) {
      case 'Reviewed': return '🔍 In screening'
      case 'Interview': return '🎙 In interview'
      case 'Accepted': return '✓ Hired'
      case 'Rejected': return '✗ Rejected'
      default: return null
    }
  }

  return (
    <div>
      <PageHeader title="Applications" subtitle="Manage job applications from candidates" />

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4 border-b border-gray-200">
          <SearchBar value={search} onChange={setSearch} placeholder="Search by candidate or job…" className="flex-1 min-w-48" />
          <select className="input w-44" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1) }}>
            <option value="">All Status</option>
            {['Pending', 'Submitted', 'Reviewed', 'Interview', 'Accepted', 'Rejected'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No applications found" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="table-th">Candidate</th>
                    <th className="table-th">Job Title</th>
                    <th className="table-th">Submitted</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filtered.map((a) => (
                    <tr key={a.applicationID} className="hover:bg-gray-50">
                      <td className="table-td font-medium text-gray-900 dark:text-slate-100">{a.candidateName ?? `Candidate #${a.candidateID}`}</td>
                      <td className="table-td">{a.jobTitle ?? `Job #${a.jobID}`}</td>
                      <td className="table-td text-gray-500 dark:text-slate-400">{format(new Date(a.submittedDate || a.createdAt), 'MMM d, yyyy')}</td>
                      <td className="table-td"><StatusBadge status={a.status} /></td>
                      <td className="table-td">
                        <div className="flex items-center gap-2">
                          {/* Resume viewer — always visible */}
                          <button
                            onClick={() => openResumeViewer(a)}
                            className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg text-blue-500"
                            title="View Resume"
                          >
                            <DocumentTextIcon className="h-4 w-4" />
                          </button>

                          {/* Reject button — only for Submitted/Pending apps */}
                          {can('UPDATE_APPLICATION_STATUS') && canManuallyReject(a.status) && (
                            <button
                              onClick={() => setEditApp(a)}
                              className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-500"
                              title="Reject Application"
                            >
                              <PencilIcon className="h-4 w-4" />
                            </button>
                          )}

                          {/* Pipeline label — for statuses managed by pipeline */}
                          {isPipelineLocked(a.status) && (
                            <span className="text-xs text-gray-400 dark:text-slate-500">
                              {pipelineLabel(a.status)}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={totalPages} totalCount={totalCount} pageSize={10} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Resume Viewer Modal */}
      <Modal
        open={!!resumeApp}
        onClose={() => { setResumeApp(null); setResume(null) }}
        title={`Resume — ${resumeApp?.candidateName ?? 'Candidate'}`}
        footer={
          <div className="flex justify-between w-full">
            <Button variant="secondary" onClick={() => { setResumeApp(null); setResume(null) }}>Close</Button>
            {resume && (
              <Button leftIcon={<ArrowDownTrayIcon className="h-4 w-4" />} loading={downloading} onClick={onDownload}>
                Download
              </Button>
            )}
          </div>
        }
      >
        {resumeLoading ? (
          <div className="flex justify-center py-8"><LoadingSpinner size="md" /></div>
        ) : resume ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-4 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
              <div className="h-10 w-10 rounded-lg bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                <DocumentTextIcon className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-gray-900 dark:text-slate-100 truncate">{resume.fileURI.split('/').pop() ?? 'Resume'}</p>
                <p className="text-sm text-gray-500 dark:text-slate-400">
                  Uploaded {format(new Date(resume.uploadedDate || resume.createdAt), 'MMMM d, yyyy')}
                </p>
              </div>
              <StatusBadge status={resume.status} />
            </div>
            <p className="text-sm text-gray-500 dark:text-slate-400 text-center">Click Download to save a copy of this resume.</p>
          </div>
        ) : (
          <div className="py-8 text-center">
            <DocumentTextIcon className="h-10 w-10 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-gray-500 dark:text-slate-400">No resume uploaded</p>
            <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">This candidate has not uploaded a resume yet.</p>
          </div>
        )}
      </Modal>

      {/* Reject Confirmation Modal */}
      <Modal
        open={!!editApp}
        onClose={() => setEditApp(null)}
        title="Reject Application"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditApp(null)}>Cancel</Button>
            <Button variant="danger" loading={saving} onClick={handleSubmit(onUpdateStatus)}>
              Confirm Reject
            </Button>
          </>
        }
      >
        <form className="space-y-4">
          <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3">
            <p className="text-sm text-red-700 dark:text-red-300">
              You are about to reject the application from <strong>{editApp?.candidateName}</strong> for <strong>{editApp?.jobTitle}</strong>.
              The candidate will be notified.
            </p>
          </div>
          <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-3 py-2 text-xs text-blue-700 dark:text-blue-300">
            All other status changes (Reviewed, Interview, Accepted) happen automatically through the screening and interview pipeline.
          </div>
          {/* Hidden field always set to Rejected */}
          <input type="hidden" value="Rejected" {...register('status')} />
        </form>
      </Modal>
    </div>
  )
}
