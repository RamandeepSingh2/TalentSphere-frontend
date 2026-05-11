import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { CalendarDaysIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline'
import { interviewsApi } from '../../api/interviews'
import { applicationsApi } from '../../api/applications'
import { usersApi } from '../../api/users'
import type { InterviewResponse, ApplicationResponse, UserResponse, UserRoleResponse } from '../../types'
import { usePermissions } from '../../hooks/usePermissions'
import { useAuth } from '../../hooks/useAuth'
import { ROLES } from '../../config/roles'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import Select from '../../components/common/Select'
import Modal from '../../components/common/Modal'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import StatusBadge from '../../components/common/StatusBadge'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import SearchBar from '../../components/common/SearchBar'
import { format } from 'date-fns'

type IForm = { date: string; time: string; location: string; interviewerID: string }
type StatusForm = { status: string; feedback: string }

const HR_NEXT_STATUSES: Record<string, { value: string; label: string }[]> = {
  Scheduled: [{ value: 'Cancelled', label: 'Cancel Interview' }],
  Passed:    [],
  Failed:    [],
  Cancelled: [{ value: 'Scheduled', label: 'Reschedule' }],
}

const MANAGER_NEXT_STATUSES: Record<string, { value: string; label: string }[]> = {
  Scheduled: [
    { value: 'Passed', label: '✓ Passed — Candidate did well' },
    { value: 'Failed', label: '✗ Failed — Candidate did not pass' },
  ],
  Passed:    [],
  Failed:    [],
  Cancelled: [],
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as any).response
    return response?.data?.message || response?.data?.Message || fallback
  }
  return fallback
}

export default function InterviewsPage() {
  const { can } = usePermissions()
  const { user } = useAuth()
  const isManager = user?.roles?.includes(ROLES.MANAGER) ?? false

  const [interviews, setInterviews] = useState<InterviewResponse[]>([])
  const [applications, setApplications] = useState<ApplicationResponse[]>([])
  const [users, setUsers] = useState<UserResponse[]>([])
  const [userRoles, setUserRoles] = useState<UserRoleResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [activeTab, setActiveTab] = useState<'pending' | 'scheduled'>('pending')

  // Schedule modal — triggered from a specific application card
  const [scheduleApp, setScheduleApp] = useState<ApplicationResponse | null>(null)
  const [saving, setSaving] = useState(false)

  // Status update modal
  const [statusInterview, setStatusInterview] = useState<InterviewResponse | null>(null)
  const [statusSaving, setStatusSaving] = useState(false)

  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [deleting, setDeleting] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<IForm>()
  const { register: regStatus, handleSubmit: handleStatusSubmit, reset: resetStatus } = useForm<StatusForm>()

  const load = async () => {
    setLoading(true)
    try {
      if (isManager) {
        const iv = await interviewsApi.getAll()
        const all = Array.isArray(iv) ? iv : []
        setInterviews(all.filter((i) => i.interviewerID === user?.userId))
      } else {
        const [iv, apps, u, ur] = await Promise.allSettled([
          interviewsApi.getAll(),
          applicationsApi.getAll({ page: 1, pageSize: 200 }),
          usersApi.getAll(),
          usersApi.getUserRoles(),
        ])
        if (iv.status === 'fulfilled') setInterviews(Array.isArray(iv.value) ? iv.value : [])
        if (apps.status === 'fulfilled') setApplications(apps.value?.data ?? [])
        if (u.status === 'fulfilled') setUsers(Array.isArray(u.value) ? u.value : [])
        if (ur.status === 'fulfilled') setUserRoles(Array.isArray(ur.value) ? ur.value : [])
      }
    } catch { toast.error('Failed to load interviews') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])
  useEffect(() => {
    if (statusInterview) resetStatus({ status: statusInterview.status, feedback: statusInterview.feedback ?? '' })
  }, [statusInterview, resetStatus])

  // Only Manager-role users in interviewer dropdown
  const managerUsers = users.filter((u) =>
    userRoles.some((ur) => ur.userId === u.userID && ur.roleName === 'Manager')
  )

  // Applications ready to interview — Reviewed status, no active interview yet
  const scheduledAppIds = new Set(
    interviews
      .filter((i) => i.status === 'Scheduled' || i.status === 'Passed')
      .map((i) => i.applicationID)
  )
  const readyToInterview = applications.filter(
    (a) => a.status === 'Reviewed' && !scheduledAppIds.has(a.applicationID)
  )

  const isInterviewLocked = (interview: InterviewResponse): boolean =>
    interview.status === 'Passed' || interview.status === 'Failed'

  const NEXT_STATUSES = isManager ? MANAGER_NEXT_STATUSES : HR_NEXT_STATUSES

  const onSchedule = async (data: IForm) => {
    if (!scheduleApp) return
    setSaving(true)
    try {
      await interviewsApi.schedule({
        applicationID: scheduleApp.applicationID,
        date: data.date,
        time: data.time,
        location: data.location,
        interviewerID: parseInt(data.interviewerID),
      })
      toast.success(`Interview scheduled for ${scheduleApp.candidateName ?? 'candidate'}.`)
      setScheduleApp(null)
      reset()
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to schedule interview'))
    } finally { setSaving(false) }
  }

  const onUpdateStatus = async (data: StatusForm) => {
    if (!statusInterview) return
    setStatusSaving(true)
    try {
      if (isManager) {
        await interviewsApi.recordOutcome(statusInterview.interviewID, {
          status: data.status as InterviewResponse['status'],
          feedback: data.feedback,
        })
      } else {
        await interviewsApi.rescheduleOrCancel(statusInterview.interviewID, {
          status: data.status as InterviewResponse['status'],
          feedback: data.feedback,
        })
      }
      toast.success('Interview updated')
      setStatusInterview(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update interview'))
    } finally { setStatusSaving(false) }
  }

  const onDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await interviewsApi.remove(deleteId)
      toast.success('Interview deleted')
      setDeleteId(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete interview'))
    } finally { setDeleting(false) }
  }

  const filteredPending = readyToInterview.filter((a) =>
    !search ||
    a.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    a.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  const filteredScheduled = interviews.filter((i) =>
    !search ||
    i.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    i.jobTitle?.toLowerCase().includes(search.toLowerCase()) ||
    i.interviewerName?.toLowerCase().includes(search.toLowerCase())
  )

  // Manager only sees their tab (no pending applications tab)
  const tabs = isManager ? ['scheduled'] : ['pending', 'scheduled']

  return (
    <div>
      <PageHeader
        title="Interviews"
        subtitle={isManager ? 'Interviews assigned to you' : 'Schedule and manage candidate interviews'}
      />

      {!isManager && (
        <div className="mb-4 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
          <strong>How it works:</strong> Candidates who passed screening appear in <strong>Ready to Interview</strong>.
          Click <strong>Schedule</strong> to assign a date, time, and interviewer (Manager).
          The Manager then records Pass or Fail after the interview.
        </div>
      )}

      {!isManager && (
        <div className="flex gap-1 mb-4 border-b border-gray-200 dark:border-gray-700">
          <button onClick={() => setActiveTab('pending')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'pending' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'}`}>
            Ready to Interview
            {readyToInterview.length > 0 && <span className="ml-2 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold px-2 py-0.5 rounded-full">{readyToInterview.length}</span>}
          </button>
          <button onClick={() => setActiveTab('scheduled')} className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${activeTab === 'scheduled' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'}`}>
            {isManager ? 'My Interviews' : 'All Interviews'}
            {interviews.length > 0 && <span className="ml-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-slate-400 text-xs font-semibold px-2 py-0.5 rounded-full">{interviews.length}</span>}
          </button>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <SearchBar value={search} onChange={setSearch} placeholder="Search interviews…" className="w-80" />
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : (activeTab === 'pending' && !isManager) ? (

          // ── READY TO INTERVIEW TAB ───────────────────────────────────────────
          filteredPending.length === 0 ? (
            <EmptyState title="No candidates ready for interview" description="Candidates who pass screening will appear here." />
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredPending.map((a) => (
                <div key={a.applicationID} className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <div className="flex items-center gap-4">
                    <div className="h-10 w-10 rounded-full bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-semibold text-violet-600 dark:text-violet-400">{a.candidateName?.charAt(0).toUpperCase() ?? 'C'}</span>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{a.candidateName ?? `Candidate #${a.candidateID}`}</p>
                      <p className="text-sm text-gray-500 dark:text-slate-400">{a.jobTitle ?? `Job #${a.jobID}`}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <StatusBadge status={a.status} />
                    {can('MANAGE_INTERVIEWS') && (
                      <Button size="sm" leftIcon={<CalendarDaysIcon className="h-4 w-4" />} onClick={() => { reset(); setScheduleApp(a) }}>
                        Schedule Interview
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )

        ) : (

          // ── ALL INTERVIEWS / MY INTERVIEWS TAB ──────────────────────────────
          filteredScheduled.length === 0 ? (
            <EmptyState
              title={isManager ? 'No interviews assigned to you' : 'No interviews yet'}
              description={isManager ? 'You have no interviews assigned yet.' : 'Scheduled interviews will appear here.'}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-800/50">
                  <tr>
                    <th className="table-th">Candidate</th>
                    <th className="table-th">Job</th>
                    <th className="table-th">Date & Time</th>
                    <th className="table-th">Location</th>
                    <th className="table-th">Interviewer</th>
                    <th className="table-th">Status</th>
                    <th className="table-th">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredScheduled.map((i) => {
                    const locked = isInterviewLocked(i)
                    return (
                      <tr key={i.interviewID} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                        <td className="table-td font-medium">{i.candidateName ?? `App #${i.applicationID}`}</td>
                        <td className="table-td">{i.jobTitle ?? '—'}</td>
                        <td className="table-td text-gray-600 dark:text-slate-400">{format(new Date(i.date), 'MMM d, yyyy')} {i.time}</td>
                        <td className="table-td">{i.location}</td>
                        <td className="table-td">{i.interviewerName ?? `User #${i.interviewerID}`}</td>
                        <td className="table-td"><StatusBadge status={i.status} /></td>
                        <td className="table-td">
                          <div className="flex gap-2 items-center">
                            {can('MANAGE_INTERVIEWS') && (
                              locked ? (
                                <div className="flex flex-col gap-0.5">
                                  <span className="text-xs font-medium text-gray-400 dark:text-slate-500">🔒 Locked</span>
                                  <span className="text-xs text-gray-400 dark:text-slate-500">{i.status} — permanent record</span>
                                </div>
                              ) : (
                                <>
                                  <button onClick={() => setStatusInterview(i)} className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg text-amber-500" title="Update Status"><PencilIcon className="h-4 w-4" /></button>
                                  <button onClick={() => setDeleteId(i.interviewID)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-500" title="Delete"><TrashIcon className="h-4 w-4" /></button>
                                </>
                              )
                            )}
                            {can('CONDUCT_INTERVIEW') && (
                              <button onClick={() => setStatusInterview(i)} className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg text-amber-500" title="Record Outcome"><PencilIcon className="h-4 w-4" /></button>
                            )}
                          </div>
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

      {/* Schedule Modal — application pre-filled, just fill date/time/location/interviewer */}
      <Modal open={!!scheduleApp} onClose={() => setScheduleApp(null)} title={`Schedule Interview — ${scheduleApp?.candidateName ?? 'Candidate'}`} size="lg"
        footer={<><Button variant="secondary" onClick={() => setScheduleApp(null)}>Cancel</Button><Button loading={saving} onClick={handleSubmit(onSchedule)}>Schedule Interview</Button></>}>
        {scheduleApp && (
          <div className="space-y-4">
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 px-4 py-3">
              <p className="font-medium text-gray-900 dark:text-white">{scheduleApp.candidateName}</p>
              <p className="text-sm text-gray-500 dark:text-slate-400">Position: <span className="font-medium">{scheduleApp.jobTitle}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Input label="Date" type="date" required error={errors.date?.message} {...register('date', { required: 'Date is required' })} />
              <Input label="Time" type="time" required error={errors.time?.message} {...register('time', { required: 'Time is required' })} />
            </div>
            <Input label="Location / Meeting Link" required error={errors.location?.message} {...register('location', { required: 'Location is required' })} />
            <Select label="Interviewer (Manager)" required placeholder="Select interviewer" error={errors.interviewerID?.message}
              options={managerUsers.map((u) => ({ value: u.userID, label: `${u.name} (${u.email})` }))}
              {...register('interviewerID', { required: 'Interviewer is required' })} />
          </div>
        )}
      </Modal>

      {/* Update Status Modal */}
      <Modal open={!!statusInterview} onClose={() => setStatusInterview(null)} title={isManager ? 'Record Interview Outcome' : 'Update Interview Status'}
        footer={<><Button variant="secondary" onClick={() => setStatusInterview(null)}>Cancel</Button><Button loading={statusSaving} onClick={handleStatusSubmit(onUpdateStatus)} disabled={!NEXT_STATUSES[statusInterview?.status ?? '']?.length}>Update</Button></>}>
        <form className="space-y-4">
          {statusInterview && NEXT_STATUSES[statusInterview.status]?.length ? (
            <>
              <p className="text-sm text-gray-500 dark:text-slate-400">
                Current status: <span className="font-medium text-gray-700 dark:text-slate-300">{statusInterview.status}</span>
              </p>
              <Select label={isManager ? 'Outcome' : 'New Status'} options={NEXT_STATUSES[statusInterview.status]} {...regStatus('status')} />
              <div>
                <label className="form-label">{isManager ? 'Interview Feedback' : 'Feedback'}</label>
                <textarea className="input min-h-[80px]" placeholder={isManager ? 'Enter your feedback about the candidate...' : ''} {...regStatus('feedback')} />
              </div>
            </>
          ) : (
            <p className="text-sm text-gray-500 dark:text-slate-400 py-4 text-center">
              This interview is <strong>{statusInterview?.status}</strong> and cannot be updated further.
            </p>
          )}
        </form>
      </Modal>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={onDelete} loading={deleting} title="Delete Interview" />
    </div>
  )
}
