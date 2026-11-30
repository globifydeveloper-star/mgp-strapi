export default {
  routes: [
    {
      method: 'GET',
      path: '/contact-submissions/export/pdf',
      handler: 'contact-submission.exportBulkPdf',
      // Admin panel session is verified in the controller (verifyAdminSession)
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/contact-submissions/export/csv',
      handler: 'contact-submission.exportBulkCsv',
      // Admin panel session is verified in the controller (verifyAdminSession)
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/contact-submissions/:id/pdf',
      handler: 'contact-submission.generateSinglePdf',
      // Admin panel session is verified in the controller (verifyAdminSession)
      config: { auth: false },
    },
    {
      method: 'GET',
      path: '/contact-submissions',
      handler: 'contact-submission.find',
    },
  ],
};


