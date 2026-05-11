import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { ClipboardDocumentCheckIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { screeningsApi } from '../../api/screenings'
import { applicationsApi } from '../../api/applications'
import type { ScreeningResponse, CreateScreeningDTO, ApplicationResponse } from '../../types'
import { usePermissions } from '../../hooks/usePermissions'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import Select from '../../components/common/Select'
import Modal from '../../components/common/Modal'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import StatusBadge from '../../components/common/StatusBadge'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import SearchBar from '../../components/common/SearchBar'
import { format } from 'date-fns'

type ScreenForm = { result: string; feedback: string }
type EditForm = { result: string; feedback: string }

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as any).response
    return response?.data?.message || response?.data?.Message || fallback
  }
  return fallback
}

export default function ScreeningsPage() {
  const { can } = usePermissions()

  const [screenings, setScreenings] = useState<ScreeningResponse[]>([])
  const [applications, setApplications] = useState<ApplicationResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<'pending' | 'done'>('pending')
  const [screenApp, setScreenApp] = useState<ApplicationResponse | null>(null)
  const [saving, setSaving] = useState(false)
  const [editScreening, setEditScreening] = useState<ScreeningResponse | null>(null)
  const [editSaving, setEditSaving] = useState(false)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const { register, handleSubmit, reset } = useForm<ScreenForm>({ defaultValues: { result: 'Pass' } })
  const { register: regEdit, handleSubmit: handleEditSubmit, reset: resetEdit } = useForm<EditForm>()

  const load = async () => {
    setLoading(true)
    try {
      const [s, a] = await Promise.allSettled([
        screeningsApi.getAll(),
        applicationsApi.getAll({ page: 1, pageSize: 200 }),
      ])
      if (s.status === 'fulfilled') setScreenings(Array.isArray(s.value) ? s.value : [])
      if (a.status === 'fulfilled') setApplications(a.value?.data ?? [])
    } catch { toast.error('Failed to load screenings') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    if (editScreening) resetEdit({ result: editScreening.result, feedback: editScreening.feedback ?? '' })
  }, [editScreening, resetEdit])

  const screenedAppIds = new Set(screenings.map((s) => s.applicationID))

  // FIX: include Reviewed status too — handles cases where status was manually set
  // or where old data exists. Key guard is !screenedAppIds.has() — if no screening
  // record exists, the candidate needs to be screened regardless of status.
  const pendingApplications = applications.filter(
    (a) => (a.status === 'Submitted' || a.status === 'Reviewed') && !screenedAppIds.has(a.applicationID)
  )

  const isLocked = (screening: ScreeningResponse): boolean => {
    const app = applications.find((a) => a.applicationID === screening.applicationID)
    return app?.status === 'Accepted' ||
           app?.status === 'Rejected' ||
           app?.status === 'Interview' ||
           app?.status === 'Reviewed'  // also lock if passed and waiting for interview
  }

  const onScreen = async (data: ScreenForm) => {
    if (!screenApp) return
    setSaving(true)
    try {
      await screeningsApi.create({
        applicationID: screenApp.applicationID,
        result: data.result as CreateScreeningDTO['result'],
        feedback: data.feedback,
      })
      toast.success(
        data.result === 'Pass'
          ? `${screenApp.candidateName ?? 'Candidate'} passed — ready for interview scheduling.`
          : `${screenApp.candidateName ?? 'Candidate'} did not pass screening.`
      )
      setScreenApp(null)
      reset({ result: 'Pass' })
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to save screening'))
    } finally { setSaving(false) }
  }

  const onEditSubmit = async (data: EditForm) => {
    if (!editScreening) return
    setEditSaving(true)
    try {
      await screeningsApi.update(editScreening.screeningID, {
        result: data.result as ScreeningResponse['result'],
        feedback: data.feedback,
      })
      toast.success('Screening updated')
      setEditScreening(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update screening'))
    } finally { setEditSaving(false) }
  }

  const onDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await screeningsApi.remove(deleteId)
      toast.success('Screening deleted')
      setDeleteId(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete screening'))
    } finally { setDeleting(false) }
  }

  const filteredPending = pendingApplications.filter((a) =>
    !search ||
    a.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    a.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  const filteredDone = screenings.filter((s) =>
    !search ||
    s.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    s.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  const lockedLabel = (screening: ScreeningResponse): string => {
    const status = applications.find(a => a.applicationID === screening.applicationID)?.status
    switch (status) {
      case 'Accepted': return 'Now an employee'
      case 'Reviewed': return 'Passed — awaiting interview'
      case 'Interview': return 'Currently in interview stage'
      default: return 'Application rejected'
    }
  }

  return (
    <div>
      <PageHeader title="Screening" subtitle="Review submitted applications and screen candidates" />

      <div className="mb-4 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
        <strong>How it works:</strong> New applications appear in <strong>Awaiting Screening</strong>.
        Click <strong>Screen</strong> to mark Pass or Fail. Passed candidates automatically move to interview scheduling.
      </div>

      <div className="flex gap-1 mb-4 border-b border-gray-200 dark:border-gray-700">
        <button onClick={() => setActiveTab('pending')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'pending' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'}`}>
          Awaiting Screening
          {pendingApplications.length > 0 && <span className="ml-2 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold px-2 py-0.5 rounded-full">{pendingApplications.length}</span>}
        </button>
        <button onClick={() => setActiveTab('done')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'done' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'}`}>
          Screening History
          {screenings.length > 0 && <span className="ml-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-slate-400 text-xs font-semibold px-2 py-0.5 rounded-full">{screenings.length}</span>}
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <SearchBar value={search} onChange={setSearch} placeholder="Search by candidate or job…" className="w-80" />
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : activeTab === 'pending' ? (
          filteredPending.length === 0 ? (
            <EmptyState title="No applications awaiting screening" description="New submitted applications will appear here." />
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredPending.map((a) => (
                <div key={a.applicationID} className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">{a.candidateName?.charAt(0).toUpperCase() ?? 'C'}</span>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{a.candidateName ?? `Candidate #${a.candidateID}`}</p>
                      <p className="text-sm text-gray-500 dark:text-slate-400">{a.jobTitle ?? `Job #${a.jobID}`}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <div className="text-right hidden sm:block">
                      <p className="text-xs text-gray-400 dark:text-slate-500">Applied</p>
                      <p className="text-sm text-gray-600 dark:text-slate-300">{format(new Date(a.submittedDate || a.createdAt), 'MMM d, yyyy')}</p>
                    </div>
                    <StatusBadge status={a.status} />
                    {can('MANAGE_SCREENINGS') && (
                      <Button size="sm" leftIcon={<ClipboardDocumentCheckIcon className="h-4 w-4" />} onClick={() => { reset({ result: 'Pass' }); setScreenApp(a) }}>
                        Screen
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : (
          filteredDone.length === 0 ? (
            <EmptyState title="No screenings yet" description="Completed screenings will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-800/50">
                  <tr>
                    <th className="table-th">Candidate</th>
                    <th className="table-th">Job</th>
                    <th className="table-th">Result</th>
                    <th className="table-th">Feedback</th>
                    <th className="table-th">Date</th>
                    <th className="table-th">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredDone.map((s) => {
                    const locked = isLocked(s)
                    return (
                      <tr key={s.screeningID} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                        <td className="table-td font-medium">{s.candidateName ?? `Application #${s.applicationID}`}</td>
                        <td className="table-td">{s.jobTitle ?? '—'}</td>
                        <td className="table-td"><StatusBadge status={s.result} /></td>
                        <td className="table-td text-gray-500 dark:text-slate-400 max-w-xs truncate">{s.feedback ?? '—'}</td>
                        <td className="table-td text-gray-500 dark:text-slate-400">{format(new Date(s.createdAt), 'MMM d, yyyy')}</td>
                        <td className="table-td">
                          {locked ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="text-xs font-medium text-gray-400 dark:text-slate-500">🔒 Locked</span>
                              <span className="text-xs text-gray-400 dark:text-slate-500">{lockedLabel(s)}</span>
                            </div>
                          ) : can('MANAGE_SCREENINGS') ? (
                            <div className="flex gap-2">
                              <button onClick={() => setEditScreening(s)} className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg text-amber-500"><PencilIcon className="h-4 w-4" /></button>
                              <button onClick={() => setDeleteId(s.screeningID)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-500"><TrashIcon className="h-4 w-4" /></button>
                            </div>
                          ) : <span className="text-xs text-gray-400">View only</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Screen Modal */}
      <Modal open={!!screenApp} onClose={() => setScreenApp(null)} title={`Screen — ${screenApp?.candidateName ?? 'Candidate'}`}
        footer={<><Button variant="secondary" onClick={() => setScreenApp(null)}>Cancel</Button><Button loading={saving} onClick={handleSubmit(onScreen)}>Save Screening</Button></>}>
        {screenApp && (
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 px-4 py-3">
              <p className="font-medium text-gray-900 dark:text-white">{screenApp.candidateName}</p>
              <p className="text-sm text-gray-500 dark:text-slate-400">Applied for: <span className="font-medium">{screenApp.jobTitle}</span></p>
              <p className="text-xs text-gray-400 dark:text-slate-500 mt-1">Applied {format(new Date(screenApp.submittedDate || screenApp.createdAt), 'MMMM d, yyyy')}</p>
            </div>
            <Select label="Screening Result" required
              options={[
                { value: 'Pass', label: '✓ Pass — Move to interview stage' },
                { value: 'Fail', label: '✗ Fail — Reject application' },
                { value: 'Pending', label: '⏳ Pending — Still reviewing' },
              ]}
              {...register('result', { required: true })}
            />
            <div>
              <label className="form-label">Feedback / Notes</label>
              <textarea className="input min-h-[80px]" placeholder="Notes about this candidate..." {...register('feedback')} />
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Screening Modal */}
      <Modal open={!!editScreening} onClose={() => setEditScreening(null)} title="Edit Screening"
        footer={<><Button variant="secondary" onClick={() => setEditScreening(null)}>Cancel</Button><Button loading={editSaving} onClick={handleEditSubmit(onEditSubmit)}>Update</Button></>}>
        <form className="space-y-4">
          <Select label="Result" required options={[{ value: 'Pending', label: 'Pending' }, { value: 'Pass', label: 'Pass' }, { value: 'Fail', label: 'Fail' }]} {...regEdit('result')} />
          <div>
            <label className="form-label">Feedback</label>
            <textarea className="input min-h-[80px]" {...regEdit('feedback')} />
          </div>
        </form>
      </Modal>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={onDelete} loading={deleting} />
    </div>
  )
}
