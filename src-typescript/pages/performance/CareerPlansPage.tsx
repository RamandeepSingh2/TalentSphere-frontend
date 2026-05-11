import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import toast from 'react-hot-toast'
import { PencilIcon, TrashIcon, EyeIcon } from '@heroicons/react/24/outline'
import { careerPlansApi } from '../../api/careerPlans'
import { employeesApi } from '../../api/employees'
import type { CareerPlanResponse } from '../../types'
import { useAuth } from '../../hooks/useAuth'
import { usePermissions } from '../../hooks/usePermissions'
import PageHeader from '../../components/common/PageHeader'
import Button from '../../components/common/Button'
import Modal from '../../components/common/Modal'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import StatusBadge from '../../components/common/StatusBadge'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import EmptyState from '../../components/common/EmptyState'
import { format } from 'date-fns'

type EditForm = {
  goals: string
  targetRole: string
  targetDate: string
  status: string
}

const getErrorMessage = (error: unknown, fallback: string): string => {
  if (error && typeof error === 'object' && 'response' in error) {
    const response = (error as any).response
    return response?.data?.message || response?.data?.Message || fallback
  }
  return fallback
}

export default function CareerPlansPage() {
  const { can } = usePermissions()
  const { isEmployee } = useAuth()

  const [plans, setPlans] = useState<CareerPlanResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [editPlan, setEditPlan] = useState<CareerPlanResponse | null>(null)
  const [viewPlan, setViewPlan] = useState<CareerPlanResponse | null>(null)
  const [deleteId, setDeleteId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const { register, handleSubmit, reset, formState: { errors } } = useForm<EditForm>()

  const load = async () => {
    setLoading(true)
    try {
      if (isEmployee()) {
        const emp = await employeesApi.getMe().catch(() => null)
        if (emp) {
          const data = await careerPlansApi.getByEmployee(emp.employeeID)
          setPlans(Array.isArray(data) ? data : [])
        }
      } else {
        const data = await careerPlansApi.getAll()
        setPlans(Array.isArray(data) ? data : [])
      }
    } catch { toast.error('Failed to load career plans') }
    finally { setLoading(false) }
  }

  useEffect(() => { load() }, [])

  useEffect(() => {
    if (editPlan) reset({
      goals:      editPlan.goals,
      targetRole: editPlan.targetRole ?? '',
      targetDate: editPlan.targetDate ? editPlan.targetDate.split('T')[0] : '',
      status:     editPlan.status,
    })
  }, [editPlan, reset])

  const onEdit = async (data: EditForm) => {
    if (!editPlan) return
    setSaving(true)
    try {
      await careerPlansApi.update(editPlan.planID, {
        goals:      data.goals || undefined,
        targetRole: data.targetRole || undefined,
        targetDate: data.targetDate || undefined,
        status:     data.status as CareerPlanResponse['status'],
      })
      toast.success('Career plan updated')
      setEditPlan(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update career plan'))
    } finally { setSaving(false) }
  }

  const onDelete = async () => {
    if (!deleteId) return
    setDeleting(true)
    try {
      await careerPlansApi.remove(deleteId)
      toast.success('Career plan deleted')
      setDeleteId(null)
      load()
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete career plan'))
    } finally { setDeleting(false) }
  }

  // Active plans first, then by date
  const sorted = [...plans].sort((a, b) => {
    const order: Record<string, number> = { InProgress: 0, Planned: 1, OnHold: 2, Completed: 3 }
    return (order[a.status] ?? 9) - (order[b.status] ?? 9)
  })

  return (
    <div>
      <PageHeader
        title={isEmployee() ? 'My Career Plan' : 'Career Plans'}
        subtitle={
          isEmployee()
            ? 'Your development goals set by your manager'
            : 'Career plans are created from Performance Reviews — one plan per review'
        }
      />

      {!isEmployee() && (
        <div className="mb-4 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-4 py-3 text-sm text-blue-700 dark:text-blue-300">
          <strong>How it works:</strong> Go to <strong>Performance Reviews</strong>, create a review,
          then click <strong>Create Plan</strong> on that review row to create a linked career plan.
          Each employee can have only one active plan at a time.
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16"><LoadingSpinner size="lg" /></div>
      ) : sorted.length === 0 ? (
        <div className="card">
          <EmptyState
            title="No career plans yet"
            description={
              isEmployee()
                ? 'Your manager will create a career plan for you after your performance review.'
                : 'Create a career plan from the Performance Reviews page.'
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sorted.map((p) => (
            <div
              key={p.planID}
              className="card p-5 flex flex-col gap-3 cursor-pointer hover:shadow-md transition-shadow"
              onClick={() => setViewPlan(p)}
            >
              {/* Header */}
              <div className="flex items-start justify-between">
                <div>
                  {!isEmployee() && (
                    <p className="text-sm font-medium text-gray-900 dark:text-slate-100">{p.employeeName ?? `Employee #${p.employeeID}`}</p>
                  )}
                  {p.targetRole && (
                    <p className="text-xs text-blue-600 dark:text-blue-400 font-medium mt-0.5">→ {p.targetRole}</p>
                  )}
                </div>
                <StatusBadge status={p.status} />
              </div>

              {/* Linked review */}
              {p.reviewPeriod && (
                <div className="text-xs text-gray-400 dark:text-slate-500 bg-gray-50 dark:bg-gray-800/50 rounded px-2 py-1">
                  Based on: {p.reviewPeriod} review
                </div>
              )}

              {/* Goals — 3 lines preview */}
              <p className="text-sm text-gray-600 dark:text-slate-400 line-clamp-3">{p.goals}</p>

              {/* Footer */}
              <div className="flex items-center justify-between text-xs text-gray-400 dark:text-slate-500 mt-auto pt-2 border-t border-gray-100 dark:border-gray-700">
                <div>
                  {p.targetDate
                    ? <span>Target: {format(new Date(p.targetDate), 'MMM d, yyyy')}</span>
                    : <span>Created {format(new Date(p.createdAt), 'MMM d, yyyy')}</span>
                  }
                </div>
                <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                  {/* Eye icon — always visible to all roles */}
                  <button
                    onClick={() => setViewPlan(p)}
                    className="p-1.5 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded text-blue-500"
                    title="View full plan"
                  >
                    <EyeIcon className="h-3.5 w-3.5" />
                  </button>
                  {can('MANAGE_CAREER_PLANS') && <>
                    <button
                      onClick={() => setEditPlan(p)}
                      className="p-1.5 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded text-amber-500"
                      title="Edit plan"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteId(p.planID)}
                      className="p-1.5 hover:bg-red-50 dark:hover:bg-red-900/20 rounded text-red-500"
                      title="Delete plan"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </>}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* View Full Career Plan Modal */}
      <Modal
        open={!!viewPlan}
        onClose={() => setViewPlan(null)}
        title={isEmployee() ? 'My Career Plan' : `Career Plan — ${viewPlan?.employeeName ?? 'Employee'}`}
        footer={<Button variant="secondary" onClick={() => setViewPlan(null)}>Close</Button>}
      >
        {viewPlan && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Status</p>
                <StatusBadge status={viewPlan.status} />
              </div>
              {viewPlan.targetRole && (
                <div>
                  <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Target Role</p>
                  <p className="font-medium">{viewPlan.targetRole}</p>
                </div>
              )}
              {viewPlan.targetDate && (
                <div>
                  <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Target Date</p>
                  <p className="font-medium">{format(new Date(viewPlan.targetDate), 'MMMM d, yyyy')}</p>
                </div>
              )}
              {viewPlan.reviewPeriod && (
                <div>
                  <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Based on Review</p>
                  <p className="font-medium">{viewPlan.reviewPeriod}</p>
                </div>
              )}
            </div>
            <div>
              <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Goals</p>
              <p className="text-sm text-gray-700 dark:text-slate-300 whitespace-pre-wrap">{viewPlan.goals}</p>
            </div>
            <div>
              <p className="text-gray-400 dark:text-slate-500 text-xs mb-1">Created</p>
              <p className="text-sm text-gray-600 dark:text-slate-400">{format(new Date(viewPlan.createdAt), 'MMMM d, yyyy')}</p>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Plan Modal */}
      <Modal
        open={!!editPlan}
        onClose={() => setEditPlan(null)}
        title={`Edit Career Plan — ${editPlan?.employeeName ?? 'Employee'}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditPlan(null)}>Cancel</Button>
            <Button loading={saving} onClick={handleSubmit(onEdit)}>Save Changes</Button>
          </>
        }
      >
        <form className="space-y-4">
          <div>
            <label className="form-label">Goals <span className="text-red-500">*</span></label>
            <textarea
              className="input min-h-[100px]"
              placeholder="What should the employee achieve..."
              {...register('goals', { required: 'Goals are required' })}
            />
            {errors.goals && <p className="text-xs text-red-500 mt-1">{errors.goals.message}</p>}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="form-label">Target Role</label>
              <input className="input" placeholder="e.g. Senior Engineer" {...register('targetRole')} />
            </div>
            <div>
              <label className="form-label">Target Date</label>
              <input className="input" type="date" {...register('targetDate')} />
            </div>
          </div>
          <select className="input" {...register('status')}>
            <option value="Planned">Planned</option>
            <option value="InProgress">In Progress</option>
            <option value="Completed">Completed</option>
            <option value="OnHold">On Hold</option>
          </select>
        </form>
      </Modal>

      <ConfirmDialog open={!!deleteId} onClose={() => setDeleteId(null)} onConfirm={onDelete} loading={deleting} title="Delete Career Plan" />
    </div>
  )
}
