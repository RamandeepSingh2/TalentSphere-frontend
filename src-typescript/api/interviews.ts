import api from './axios'
import type { InterviewResponse, CreateInterviewDTO, ScheduleInterviewDTO, UpdateInterviewStatusDTO } from '../types'

export const interviewsApi = {
  getAll: () => api.get<any>('/interviews').then((r) => r.data?.data ?? r.data),
  getDetailed: () => api.get<any>('/interviews/detailed').then((r) => r.data?.data ?? r.data),
  getById: (id: number) => api.get<any>(`/interviews/${id}`).then((r) => r.data?.data ?? r.data),
  getByApplication: (applicationId: number) =>
    api.get<any>(`/interviews/application/${applicationId}`).then((r) => r.data?.data ?? r.data),
  schedule: (data: ScheduleInterviewDTO) =>
    api.post<any>('/interviews/schedule', data).then((r) => r.data?.data ?? r.data),
  create: (data: CreateInterviewDTO) =>
    api.post<any>('/interviews', data).then((r) => r.data?.data ?? r.data),
  update: (id: number, data: Partial<CreateInterviewDTO>) =>
    api.put<any>(`/interviews/${id}`, data).then((r) => r.data?.data ?? r.data),
  rescheduleOrCancel: (id: number, data: UpdateInterviewStatusDTO) =>
    api.patch<any>(`/interviews/${id}/reschedule`, data).then((r) => r.data?.data ?? r.data),
  recordOutcome: (id: number, data: UpdateInterviewStatusDTO) =>
    api.patch<any>(`/interviews/${id}/outcome`, data).then((r) => r.data?.data ?? r.data),
  remove: (id: number) => api.delete(`/interviews/${id}`),
}