export default {
  routes: [
    {
      method: 'GET',
      path: '/all-leads',
      handler: 'all-lead.find',
      
    },
    {
      method: 'GET',
      path: '/all-leads/export/csv',
      handler: 'all-lead.exportBulkCsv',
      // Admin panel session is verified in the controller (verifyAdminSession)
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/all-leads/export/pdf',
      handler: 'all-lead.exportBulkPdf',
      // Admin panel session is verified in the controller (verifyAdminSession)
      config: { auth: false },
    },
    {
      method: 'POST',
      path: '/all-leads',
      handler: 'all-lead.create',
      config: {
      },
    },
  ],
};


