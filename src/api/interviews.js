import api from './axios'

export const interviewsApi = {
  getAll: () => api.get('/interviews').then((r) => r.data?.data ?? r.data),
  getDetailed: () => api.get('/interviews/detailed').then((r) => r.data?.data ?? r.data),
  getById: (id) => api.get(`/interviews/${id}`).then((r) => r.data?.data ?? r.data),
  getByApplication: (applicationId) =>
    api.get(`/interviews/application/${applicationId}`).then((r) => r.data?.data ?? r.data),
  schedule: (data) =>
    api.post('/interviews/schedule', data).then((r) => r.data?.data ?? r.data),
  create: (data) =>
    api.post('/interviews', data).then((r) => r.data?.data ?? r.data),
  update: (id, data) =>
    api.put(`/interviews/${id}`, data).then((r) => r.data?.data ?? r.data),
  rescheduleOrCancel: (id, data) =>
    api.patch(`/interviews/${id}/reschedule`, data).then((r) => r.data?.data ?? r.data),
  recordOutcome: (id, data) =>
    api.patch(`/interviews/${id}/outcome`, data).then((r) => r.data?.data ?? r.data),
  remove: (id) => api.delete(`/interviews/${id}`),
}