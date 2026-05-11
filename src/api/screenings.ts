import api from './axios'
import type { ScreeningResponse, CreateScreeningDTO, UpdateScreeningDTO } from '../types'

export const screeningsApi = {
  getAll: () => api.get<any>('/screenings').then((r) => r.data?.data ?? r.data),
  getById: (id: number) => api.get<any>(`/screenings/${id}`).then((r) => r.data?.data ?? r.data),
  getByApplication: (applicationId: number) =>
    api.get<any>(`/screenings/application/${applicationId}`).then((r) => r.data?.data ?? r.data),
  create: (data: CreateScreeningDTO) =>
    api.post<any>('/screenings', data).then((r) => r.data?.data ?? r.data),
  update: (id: number, data: UpdateScreeningDTO) =>
    api.put<any>(`/screenings/${id}`, data).then((r) => r.data?.data ?? r.data),
  remove: (id: number) => api.delete(`/screenings/${id}`),
}