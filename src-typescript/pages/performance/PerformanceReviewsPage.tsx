import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { PlusIcon, PencilIcon, TrashIcon, ClipboardDocumentListIcon, EyeIcon } from '@heroicons/react/24/outline'
import { performanceApi } from '../../api/performance'
import { careerPlansApi } from '../../api/careerPlans'
import { employeesApi } from '../../api/employees'
import type { PerformanceReviewResponse, CreatePerformanceReviewDTO, EmployeeResponse } from '../../types'
import { useAuth } from '../../hooks/useAuth'
import { usePermissions } from '../../hooks/usePermissions'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import Input from '../../components/common/Input'
import Select from '../../components/common/Select'
import Modal from '../../components/common/Modal'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import SearchBar from '../../components/common/SearchBar'
import { format } from 'date-fns'

type ReviewForm = {
  employeeID: string
  reviewDate: string
  rating: string
  comments: string
  reviewPeriod: string
  areasToImprove: string
}

type PlanForm = {
  goals: string
  targetRole: string
  targetDate: string
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as any).response
    return response?.data?.message || response?.data?.Message || fallback
  }
  return fallback
}

const TextCell = ({ text }: { text?: string | null }) => {
  if (!text) return <span className="text-gray-400">—</span>
  return (
    <span
      title={text}
      className="text-gray-500 dark:text-slate-400 cursor-help"
      style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}
    >
      {text}
    </span>
  )
}

export default function PerformanceReviewsPage() {
  const { can } = usePermissions()
  const { isEmployee } = useAuth()

  const [reviews, setReviews] = useState<PerformanceReviewResponse[]>([])
  const [employees, setEmployees] = useState<EmployeeResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [editReview, setEditReview] = useState<PerformanceReviewResponse | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const [planReview, setPlanReview] = useState<PerformanceReviewResponse | null>(null)
  const [planSaving, setPlanSaving] = useState(false)

  const [viewReview, setViewReview] = useState<PerformanceReviewResponse | null>(null)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<ReviewForm>()
  const { register: regPlan, handleSubmit: handlePlanSubmit, reset: resetPlan, formState: { errors: planErrors } } = useForm<PlanForm>()

  const load = async () => {
    setLoading(true)
    try {
      if (isEmployee()) {
        const emp = await employeesApi.getMe().catch(() => null)
        const r = await performanceApi.getAll(emp?.employeeID)
        setReviews(Array.isArray(r) ? r : [])
      } else {
        const [r, e] = await Promise.allSettled([
          performanceApi.getAll(undefined),
          employeesApi.getAll(),
        ])
        if (r.status === 'fulfilled') setReviews(Array.isArray(r.value) ? r.value : [])
        if (e.status === 'fulfilled') setEmployees(e.value)
      }
    } catch { toast.error('Failed to load reviews') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    if (editReview) {
      reset({
        employeeID:     String(editReview.employeeID),
        reviewDate:     editReview.reviewDate?.split('T')[0],
        rating:         String(editReview.rating),
        comments:       editReview.comments ?? '',
        reviewPeriod:   editReview.reviewPeriod ?? '',
        areasToImprove: editReview.areasToImprove ?? '',
      })
    } else {
      reset({ rating: '3', reviewPeriod: '', areasToImprove: '', comments: '' })
    }
  }, [editReview, showCreate, reset])

  useEffect(() => {
    if (planReview) resetPlan({ goals: '', targetRole: '', targetDate: '' })
  }, [planReview, resetPlan])

  const onSubmit = async (data: ReviewForm) => {
    setSaving(true)
    try {
      const payload: CreatePerformanceReviewDTO = {
        employeeID:     parseInt(data.employeeID),
        reviewDate:     data.reviewDate,
        rating:         parseInt(data.rating),
        comments:       data.comments || undefined,
        reviewPeriod:   data.reviewPeriod || undefined,
        areasToImprove: data.areasToImprove || undefined,
      }

      if (editReview) {
        await performanceApi.update(editReview.reviewID, {
          reviewDate:     payload.reviewDate,
          rating:         payload.rating,
          comments:       payload.comments,
          reviewPeriod:   payload.reviewPeriod,
          areasToImprove: payload.areasToImprove,
        })
        toast.success('Review updated')
        setEditReview(null)
      } else {
        await performanceApi.create(payload)
        toast.success('Review created — employee has been notified')
        setShowCreate(false)
      }
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to save review'))
    } finally { setSaving(false) }
  }

  const onCreatePlan = async (data: PlanForm) => {
    if (!planReview) return
    setPlanSaving(true)
    try {
      await careerPlansApi.create({
        employeeID: planReview.employeeID,
        goals:      data.goals,
        targetRole: data.targetRole || undefined,
        targetDate: data.targetDate || undefined,
        reviewID:   planReview.reviewID,
        status:     'Planned',
      })
      toast.success('Career plan created and linked to this review')
      setPlanReview(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to create career plan'))
    } finally { setPlanSaving(false) }
  }

  const onDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await performanceApi.remove(deleteId)
      toast.success('Review deleted')
      setDeleteId(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete review'))
    } finally { setDeleting(false) }
  }

  const filtered = reviews.filter((r) =>
  !search || (
    isEmployee()
      ? r.reviewPeriod?.toLowerCase().includes(search.toLowerCase()) ||
        r.comments?.toLowerCase().includes(search.toLowerCase())
      : r.employeeName?.toLowerCase().includes(search.toLowerCase())
  )
)

  const RatingStars = ({ rating }: { rating: number }) => (
    <div className="flex items-center gap-1">
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} className={`text-base ${i < rating ? 'text-yellow-400' : 'text-gray-200 dark:text-gray-600'}`}>★</span>
      ))}
      <span className="text-xs text-gray-500 dark:text-slate-400 ml-1">{rating}/5</span>
    </div>
  )

  return (
    <div>
      <PageHeader
        title={isEmployee() ? 'My Performance Reviews' : 'Performance Reviews'}
        subtitle="Track and manage employee performance evaluations"
        actions={can('MANAGE_REVIEWS') && (
          <Button leftIcon={<PlusIcon className="h-4 w-4" />} onClick={() => { reset({ rating: '3' }); setShowCreate(true) }}>
            New Review
          </Button>
        )}
      />

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-200">
          <SearchBar value={search} onChange={setSearch} placeholder={isEmployee() ? 'Search by period or comments…' : 'Search by employee name…'} className="w-80" />
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
        ) : filtered.length === 0 ? (
          <EmptyState title="No reviews found" description="Create the first performance review." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50">
                <tr>
                  {!isEmployee() && <th className="table-th">Employee</th>}
                  <th className="table-th">Period</th>
                  <th className="table-th">Date</th>
                  <th className="table-th">Rating</th>
                  <th className="table-th" style={{ minWidth: 160 }}>Comments</th>
                  <th className="table-th" style={{ minWidth: 160 }}>Areas to Improve</th>
                  {isEmployee() ? <th className="table-th">View Review</th> : <th className="table-th">Career Plan</th>}
                  {can('MANAGE_REVIEWS') && <th className="table-th">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((r) => (
                  <tr
                    key={r.reviewID}
                    className="hover:bg-gray-50 cursor-pointer"
                    onClick={() => setViewReview(r)}
                  >
                    {!isEmployee() && (
                      <td className="table-td font-medium" onClick={(e) => e.stopPropagation()}>
                        {r.employeeName ?? `Employee #${r.employeeID}`}
                      </td>
                    )}
                    <td className="table-td text-gray-600 dark:text-slate-400" onClick={(e) => e.stopPropagation()}>
                      {r.reviewPeriod ?? '—'}
                    </td>
                    <td className="table-td text-gray-600 dark:text-slate-400" onClick={(e) => e.stopPropagation()}>
                      {format(new Date(r.reviewDate), 'MMM d, yyyy')}
                    </td>
                    <td className="table-td" onClick={(e) => e.stopPropagation()}>
                      <RatingStars rating={r.rating} />
                    </td>
                    <td className="table-td" style={{ maxWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                      <TextCell text={r.comments} />
                    </td>
                    <td className="table-td" style={{ maxWidth: 180 }} onClick={(e) => e.stopPropagation()}>
                      <TextCell text={r.areasToImprove} />
                    </td>

                    {/* Career Plan column
                        Manager/HR → "Create plan" button (stops row click)
                        Employee   → Eye icon button (opens full review modal)
                    */}
                    <td className="table-td">
                      {can('MANAGE_REVIEWS') ? (
                        <button
                          onClick={(e) => { e.stopPropagation(); setPlanReview(r) }}
                          className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline"
                          title="Create career plan from this review"
                        >
                          <ClipboardDocumentListIcon className="h-3.5 w-3.5" />
                          Create plan
                        </button>
                      ) : (
                        <button
                          onClick={() => setViewReview(r)}
                          className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-lg text-blue-500"
                          title="View full review"
                        >
                          <EyeIcon className="h-4 w-4" />
                        </button>
                      )}
                    </td>

                    {can('MANAGE_REVIEWS') && (
                      <td className="table-td" onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-2">
                          <button onClick={() => setEditReview(r)} className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg text-amber-500"><PencilIcon className="h-4 w-4" /></button>
                          <button onClick={() => setDeleteId(r.reviewID)} className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg text-red-500"><TrashIcon className="h-4 w-4" /></button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* View Full Review Modal */}
      <Modal
        open={!!viewReview}
        onClose={() => setViewReview(null)}
        title={isEmployee() ? 'My Performance Review' : `Review — ${viewReview?.employeeName ?? 'Employee'}`}
        footer={<Button variant="secondary" onClick={() => setViewReview(null)}>Close</Button>}
      >
        {viewReview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Period</p>
                <p className="font-medium">{viewReview.reviewPeriod ?? '—'}</p>
              </div>
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Date</p>
                <p className="font-medium">{format(new Date(viewReview.reviewDate), 'MMMM d, yyyy')}</p>
              </div>
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Rating</p>
                <RatingStars rating={viewReview.rating} />
              </div>
              {viewReview.managerName && (
                <div>
                  <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Reviewed by</p>
                  <p className="font-medium">{viewReview.managerName}</p>
                </div>
              )}
            </div>
            {viewReview.comments && (
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Comments</p>
                <p className="text-sm text-gray-700 dark:text-slate-300 whitespace-pre-wrap">{viewReview.comments}</p>
              </div>
            )}
            {viewReview.areasToImprove && (
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Areas to Improve</p>
                <p className="text-sm text-gray-700 dark:text-slate-300 whitespace-pre-wrap">{viewReview.areasToImprove}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Review Modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New Performance Review" size="lg"
        footer={<><Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button><Button loading={saving} onClick={handleSubmit(onSubmit)}>Create</Button></>}>
        <form className="space-y-4">
          <Select label="Employee" required placeholder="Select employee" error={errors.employeeID?.message}
            options={employees.map((e) => ({ value: e.employeeID, label: e.name }))}
            {...register('employeeID', { required: 'Employee is required' })} />
          <div className="grid grid-cols-2 gap-4">
            <Input label="Review Date" type="date" required error={errors.reviewDate?.message}
              {...register('reviewDate', { required: 'Date is required' })} />
            <div>
              <label className="form-label">Review Period</label>
              <input className="input" placeholder="e.g. Q1 2026, Annual 2025" {...register('reviewPeriod')} />
            </div>
          </div>
          <Select label="Rating" options={[1,2,3,4,5].map((n) => ({ value: n, label: `${n} Star${n > 1 ? 's' : ''}` }))}
            {...register('rating')} />
          <div>
            <label className="form-label">Comments</label>
            <textarea className="input min-h-[70px]" placeholder="Overall performance summary..." {...register('comments')} />
          </div>
          <div>
            <label className="form-label">Areas to Improve</label>
            <textarea className="input min-h-[70px]" placeholder="What should the employee focus on improving..." {...register('areasToImprove')} />
          </div>
        </form>
      </Modal>

      {/* Edit Review Modal */}
      <Modal open={!!editReview} onClose={() => setEditReview(null)} title="Edit Review" size="lg"
        footer={<><Button variant="secondary" onClick={() => setEditReview(null)}>Cancel</Button><Button loading={saving} onClick={handleSubmit(onSubmit)}>Save</Button></>}>
        <form className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Input label="Review Date" type="date" required error={errors.reviewDate?.message}
              {...register('reviewDate', { required: 'Date is required' })} />
            <div>
              <label className="form-label">Review Period</label>
              <input className="input" placeholder="e.g. Q1 2026" {...register('reviewPeriod')} />
            </div>
          </div>
          <Select label="Rating" options={[1,2,3,4,5].map((n) => ({ value: n, label: `${n} Star${n > 1 ? 's' : ''}` }))}
            {...register('rating')} />
          <div>
            <label className="form-label">Comments</label>
            <textarea className="input min-h-[70px]" {...register('comments')} />
          </div>
          <div>
            <label className="form-label">Areas to Improve</label>
            <textarea className="input min-h-[70px]" {...register('areasToImprove')} />
          </div>
        </form>
      </Modal>

      {/* Create Career Plan from Review Modal */}
      <Modal
        open={!!planReview}
        onClose={() => setPlanReview(null)}
        title={`Create Career Plan — ${planReview?.employeeName ?? 'Employee'}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPlanReview(null)}>Cancel</Button>
            <Button loading={planSaving} onClick={handlePlanSubmit(onCreatePlan)}>Create Career Plan</Button>
          </>
        }
      >
        {planReview && (
          <div className="space-y-4">
            <div className="rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
              Creating plan based on <strong>{planReview.reviewPeriod ?? 'this review'}</strong> — Rating: <strong>{planReview.rating}/5</strong>
              {planReview.areasToImprove && (
                <p className="mt-1 text-xs opacity-80">Areas to improve: {planReview.areasToImprove}</p>
              )}
            </div>
            <div>
              <label className="form-label">Goals <span className="text-red-500">*</span></label>
              <textarea
                className="input min-h-[100px]"
                placeholder="What should the employee achieve in the next period..."
                {...regPlan('goals', { required: 'Goals are required' })}
              />
              {planErrors.goals && <p className="text-xs text-red-500 mt-1">{planErrors.goals.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="form-label">Target Role</label>
                <input className="input" placeholder="e.g. Senior Engineer" {...regPlan('targetRole')} />
              </div>
              <div>
                <label className="form-label">Target Date</label>
                <input className="input" type="date" {...regPlan('targetDate')} />
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={onDelete} loading={deleting} title="Delete Review" />
    </div>
  )
}
