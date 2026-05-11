import api from './axios'

export const usersApi = {
  getAll: () => api.get('/users').then((r) => r.data),
  getById: (id) => api.get(`/users/${id}`).then((r) => r.data),
  update: (id, data) =>
    api.put(`/users/${id}`, data).then((r) => r.data),
  remove: (id) => api.delete(`/users/${id}`),

  // Roles
  getAllRoles: () => api.get('/roles').then((r) => r.data),
  getUserRoles: () => api.get('/userroles').then((r) => r.data),
  assignRole: (userId, roleId) =>
    api.post('/userroles', { userId, roleId }).then((r) => r.data),
  updateUserRole: (id, userId, roleId) =>
    api.put(`/userroles/${id}`, { userId, roleId }).then((r) => r.data),
  removeUserRole: (id) => api.delete(`/userroles/${id}`),
}
