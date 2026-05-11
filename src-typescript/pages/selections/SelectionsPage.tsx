import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { CheckCircleIcon, XCircleIcon, UserPlusIcon } from '@heroicons/react/24/outline'
import { selectionsApi } from '../../api/selections'
import { interviewsApi } from '../../api/interviews'
import type { SelectionResponse, InterviewResponse } from '../../types'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import Modal from '../../components/common/Modal'
import StatusBadge from '../../components/common/StatusBadge'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import SearchBar from '../../components/common/SearchBar'
import { format } from 'date-fns'

type DecisionForm = { decision: string; notes: string; department: string; position: string }

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as any).response
    return response?.data?.message || response?.data?.Message || fallback
  }
  return fallback
}

export default function SelectionsPage() {
  const [selections, setSelections] = useState<SelectionResponse[]>([])
  const [passedInterviews, setPassedInterviews] = useState<InterviewResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedInterview, setSelectedInterview] = useState<InterviewResponse | null>(null)
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState<'pending' | 'decided'>('pending')

  const { register, handleSubmit, reset, watch, formState: { errors } } = useForm<DecisionForm>({
    defaultValues: { decision: 'Selected' }
  })

  const decisionValue = watch('decision')

  const load = async () => {
    setLoading(true)
    try {
      const [s, iv] = await Promise.allSettled([
        selectionsApi.getDetailed(),
        interviewsApi.getAll(),
      ])

      const decidedAppIds = new Set(
        s.status === 'fulfilled' ? (s.value ?? []).map((sel) => sel.applicationID) : []
      )

      if (s.status === 'fulfilled') setSelections(s.value ?? [])

      if (iv.status === 'fulfilled') {
        const all = Array.isArray(iv.value) ? iv.value : []
        // Only show Passed interviews that have NOT been decided yet
        setPassedInterviews(
          all.filter((i) =>
            (i.status === 'Passed' || i.status === 'Completed') &&
            !decidedAppIds.has(i.applicationID)
          )
        )
      }
    } catch { toast.error('Failed to load selections') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  const openDecisionModal = (interview: InterviewResponse) => {
    setSelectedInterview(interview)
    reset({
      decision: 'Selected',
      notes: interview.feedback ?? '',
      department: '',
      position: interview.jobTitle ?? '',
    })
  }

  const onDecide = async (data: DecisionForm) => {
    if (!selectedInterview) return
    setSaving(true)
    try {
      await selectionsApi.decide({
        applicationID: selectedInterview.applicationID,
        decision: data.decision as 'Selected' | 'Rejected',
        notes: data.notes,
        department: data.department || undefined,
        position: data.position || undefined,
      })
      toast.success(
        data.decision === 'Selected'
          ? `${selectedInterview.candidateName ?? 'Candidate'} has been selected! Employee record created.`
          : `${selectedInterview.candidateName ?? 'Candidate'} has been rejected. Notification sent.`
      )
      setSelectedInterview(null)
      reset()
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to make decision'))
    } finally { setSaving(false) }
  }

  const filteredPending = passedInterviews.filter((i) =>
    !search ||
    i.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    i.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  const filteredDecided = selections.filter((s) =>
    !search ||
    s.candidateName?.toLowerCase().includes(search.toLowerCase()) ||
    s.jobTitle?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div>
      <PageHeader
        title="Final Selections"
        subtitle="Review passed interviews and make hiring decisions"
      />

      {/* Info banner */}
      <div className="mb-4 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
        <strong>How it works:</strong> Only candidates who passed their interview appear here.
        Click <strong>Make Decision</strong> to hire or reject them.
        Selecting a candidate automatically creates an Employee record.
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 border-b border-gray-200 dark:border-gray-700">
        <button
          onClick={() => setActiveTab('pending')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'pending'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'
          }`}
        >
          Awaiting Decision
          {passedInterviews.length > 0 && (
            <span className="ml-2 bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold px-2 py-0.5 rounded-full">
              {passedInterviews.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('decided')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'decided'
              ? 'border-blue-500 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400'
          }`}
        >
          Decision History
          {selections.length > 0 && (
            <span className="ml-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-slate-400 text-xs font-semibold px-2 py-0.5 rounded-full">
              {selections.length}
            </span>
          )}
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700">
          <SearchBar value={search} onChange={setSearch} placeholder="Search by candidate or job…" className="w-80" />
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : activeTab === 'pending' ? (

          // ── AWAITING DECISION TAB ────────────────────────────────────────────
          filteredPending.length === 0 ? (
            <EmptyState
              title="No candidates awaiting decision"
              description="Candidates who pass their interview will appear here for a final hiring decision."
            />
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {filteredPending.map((i) => (
                <div key={i.interviewID} className="flex items-center justify-between px-6 py-4 hover:bg-gray-50 dark:hover:bg-gray-800/50">
                  <div className="flex items-center gap-4">
                    {/* Avatar */}
                    <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                        {i.candidateName?.charAt(0).toUpperCase() ?? 'C'}
                      </span>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900 dark:text-white">{i.candidateName ?? `Candidate #${i.applicationID}`}</p>
                      <p className="text-sm text-gray-500 dark:text-slate-400">{i.jobTitle ?? '—'}</p>
                      {i.feedback && (
                        <p className="text-xs text-gray-400 dark:text-slate-500 mt-0.5 max-w-md truncate">
                          Feedback: {i.feedback}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-4 flex-shrink-0">
                    <div className="text-right hidden sm:block">
                      <p className="text-xs text-gray-400 dark:text-slate-500">Interview date</p>
                      <p className="text-sm text-gray-600 dark:text-slate-300">{format(new Date(i.date), 'MMM d, yyyy')}</p>
                    </div>
                    <StatusBadge status={i.status} />
                    <Button
                      leftIcon={<UserPlusIcon className="h-4 w-4" />}
                      onClick={() => openDecisionModal(i)}
                      size="sm"
                    >
                      Make Decision
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )

        ) : (

          // ── DECISION HISTORY TAB ─────────────────────────────────────────────
          filteredDecided.length === 0 ? (
            <EmptyState title="No decisions made yet" description="Past hiring decisions will appear here." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-50 dark:bg-gray-800/50">
                  <tr>
                    <th className="table-th">Candidate</th>
                    <th className="table-th">Job</th>
                    <th className="table-th">Decision</th>
                    <th className="table-th">Notes</th>
                    <th className="table-th">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {filteredDecided.map((s) => (
                    <tr key={s.selectionID} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="table-td font-medium">{s.candidateName ?? `Application #${s.applicationID}`}</td>
                      <td className="table-td">{s.jobTitle ?? '—'}</td>
                      <td className="table-td"><StatusBadge status={s.decision} /></td>
                      <td className="table-td text-gray-500 dark:text-slate-400 max-w-xs truncate">{s.notes ?? '—'}</td>
                      <td className="table-td text-gray-500 dark:text-slate-400">{format(new Date(s.date || s.createdAt), 'MMM d, yyyy')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Decision Modal */}
      <Modal
        open={!!selectedInterview}
        onClose={() => setSelectedInterview(null)}
        title={`Make Decision — ${selectedInterview?.candidateName ?? 'Candidate'}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelectedInterview(null)}>Cancel</Button>
            <Button
              loading={saving}
              onClick={handleSubmit(onDecide)}
              variant={decisionValue === 'Selected' ? 'primary' : 'danger'}
              leftIcon={decisionValue === 'Selected' ? <CheckCircleIcon className="h-4 w-4" /> : <XCircleIcon className="h-4 w-4" />}
            >
              {decisionValue === 'Selected' ? 'Hire & Create Employee' : 'Reject Candidate'}
            </Button>
          </>
        }
      >
        {selectedInterview && (
          <div className="space-y-4">
            {/* Candidate summary */}
            <div className="rounded-lg bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
                  <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
                    {selectedInterview.candidateName?.charAt(0).toUpperCase() ?? 'C'}
                  </span>
                </div>
                <div>
                  <p className="font-medium text-gray-900 dark:text-white">{selectedInterview.candidateName}</p>
                  <p className="text-sm text-gray-500 dark:text-slate-400">Applied for: <span className="font-medium">{selectedInterview.jobTitle}</span></p>
                </div>
                <div className="ml-auto"><StatusBadge status={selectedInterview.status} /></div>
              </div>
              {selectedInterview.feedback && (
                <p className="mt-2 text-sm text-gray-500 dark:text-slate-400 border-t border-gray-200 dark:border-gray-700 pt-2">
                  <span className="font-medium">Interview feedback:</span> {selectedInterview.feedback}
                </p>
              )}
            </div>

            {/* Decision */}
            <div>
              <label className="form-label">Decision <span className="text-red-500">*</span></label>
              <div className="grid grid-cols-2 gap-3 mt-1">
                <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                  decisionValue === 'Selected'
                    ? 'border-green-500 bg-green-50 dark:bg-green-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300'
                }`}>
                  <input type="radio" value="Selected" {...register('decision')} className="sr-only" />
                  <CheckCircleIcon className={`h-5 w-5 ${decisionValue === 'Selected' ? 'text-green-500' : 'text-gray-400'}`} />
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">Select</p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">Creates employee record</p>
                  </div>
                </label>
                <label className={`flex items-center gap-3 p-3 rounded-lg border-2 cursor-pointer transition-colors ${
                  decisionValue === 'Rejected'
                    ? 'border-red-500 bg-red-50 dark:bg-red-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300'
                }`}>
                  <input type="radio" value="Rejected" {...register('decision')} className="sr-only" />
                  <XCircleIcon className={`h-5 w-5 ${decisionValue === 'Rejected' ? 'text-red-500' : 'text-gray-400'}`} />
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">Reject</p>
                    <p className="text-xs text-gray-500 dark:text-slate-400">Notifies candidate</p>
                  </div>
                </label>
              </div>
            </div>

            {/* Department + Position — only shown when Selected */}
            {decisionValue === 'Selected' && (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="form-label">Department</label>
                  <input className="input" placeholder="e.g. Engineering" {...register('department')} />
                </div>
                <div>
                  <label className="form-label">Position</label>
                  <input className="input" placeholder="e.g. Software Engineer" {...register('position')} />
                </div>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="form-label">Notes</label>
              <textarea
                className="input min-h-[80px]"
                placeholder="Optional notes about this decision…"
                {...register('notes')}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
