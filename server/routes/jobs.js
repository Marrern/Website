const express = require('express');
const router = express.Router();

// Initial Malta-only employer-direct pilot. Listings are manually verified against
// the employers' public careers pages; applications always open on the employer site.
// Refresh this list when checking the sources, and remove vacancies after their deadline.
const JOBS_CHECKED_AT = '2026-12-16';
// Import timestamp for the current curated employer-feed batch. New imported jobs
// should carry their own importedAt date; user-created marketplace listings do not use this feed.
const JOBS_IMPORTED_AT = '2026-12-17';
const IMPORTED_JOB_RETENTION_DAYS = 30;

const employerJobs = [
  // Debono Group
  { id: 'debono-92990', categorySlug: 'customer-service-jobs', title: 'Cashier', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'Hybrid', datePosted: '2026-11-26', closingDate: '2026-12-31', description: 'Handle customer payments, maintain transaction records, reconcile cash drawers and support finance and administration. Previous cashier, customer service, retail or administrative experience is an asset.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/92990/cashier', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-93691', categorySlug: 'skilled-trades-jobs', title: 'Bodyshop Assembler', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'On-site', datePosted: '2026-11-24', closingDate: '2026-12-31', description: 'Refit and assemble vehicle components after repair and paint processes, inspect completed work and support quality control. Automotive bodyshop experience is preferred; a driving licence is required.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/93691/bodyshop-assembler', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-93664', categorySlug: 'finance-legal-jobs', title: 'Credit Control Leader', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'Hybrid', datePosted: '2026-11-23', closingDate: '2026-12-31', description: 'Lead the credit control function, oversee debt recovery, manage complex debtor cases and coordinate with legal and finance teams. Requires 5+ years of relevant experience and previous leadership experience.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/93664/credit-control-leader', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-93556', categorySlug: 'skilled-trades-jobs', title: 'Technician - Material Handling Equipment & Mobile Shelving', company: 'Storage Systems Limited', location: 'Malta', employmentType: 'Full-time', workplace: 'On-site', datePosted: '2026-11-17', closingDate: '2026-12-31', description: 'Service, maintain and repair material handling equipment and mobile shelving systems. Mechanical, electrical or maintenance experience is an advantage; training is available.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/93556/technician-material-handling-equipment-and-mobile-shelving', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-93506', categorySlug: 'sales-marketing-jobs', title: 'Sales Executive', company: 'Storage Systems Limited', location: 'Paola, Malta', employmentType: 'Full-time', workplace: 'On-site', datePosted: '2026-11-16', closingDate: '2026-12-31', description: 'Manage the sales process for storage and shelving products, develop client relationships, build a sales pipeline and meet targets. Sales experience, English and Maltese are required.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/93506/sales-executive', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-93202', categorySlug: 'internship-graduate', title: 'Business Administrator - Apprenticeship', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Apprenticeship', workplace: 'On-site', datePosted: '2026-11-04', closingDate: '2026-12-31', description: 'MCAST student placement supporting business administration, vehicle registration, sales administration and logistics. This is a supervised student placement, not a full-time permanent role.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/93202/business-administrator-apprenticeship', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-90547', categorySlug: 'skilled-trades-jobs', title: 'Technician (Auto Mechanic)', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'On-site', datePosted: '2026-10-30', closingDate: '2026-12-31', description: 'Carry out vehicle servicing, mechanical repairs, diagnostics, troubleshooting and quality checks. Requires an MCAST Level 4 mechanical qualification or equivalent and at least two years of automotive repair experience.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/90547/technician-auto-mechanic', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-92988', categorySlug: 'finance-legal-jobs', title: 'Income Auditor', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'Hybrid', datePosted: '2026-10-28', closingDate: '2026-12-31', description: 'Finance vacancy listed by Michael Debono Ltd. See the employer page for the full job description and requirements.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/92988/income-auditor', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },
  { id: 'debono-92816', categorySlug: 'customer-service-jobs', title: 'Parts Advisor', company: 'Michael Debono Ltd', location: 'Malta', employmentType: 'Full-time', workplace: 'On-site', datePosted: '2026-10-22', closingDate: '2026-12-31', description: 'Parts Advisor vacancy listed by Michael Debono Ltd. See the employer page for the full job description and requirements.', applyUrl: 'https://careers.debonogroup.com.mt/jobs/92816/parts-advisor', sourceUrl: 'https://careers.debonogroup.com.mt/', source: 'Debono Group' },

  // WasteServ Malta
  { id: 'wasteserv-170', categorySlug: 'skilled-trades-jobs', title: 'Electrician', company: 'WasteServ Malta Ltd', location: 'Naxxar, Malta', employmentType: 'See employer listing', closingDate: '2026-12-28', description: 'Vacancy reference 010/2026. See WasteServ’s official vacancy notice for the full duties, eligibility criteria and application instructions.', applyUrl: 'https://wsm.com.mt/en/vacancies?id=170', sourceUrl: 'https://wsm.com.mt/en/vacancies', source: 'WasteServ Malta' },
  { id: 'wasteserv-178', categorySlug: 'full-time-jobs', title: 'Senior Supervisor - Health & Safety and Security', company: 'WasteServ Malta Ltd', location: 'Malta', employmentType: 'See employer listing', closingDate: '2026-12-28', description: 'Vacancy reference 013/2026. See WasteServ’s official vacancy notice for the full duties, eligibility criteria and application instructions.', applyUrl: 'https://wsm.com.mt/en/vacancies?id=178', sourceUrl: 'https://wsm.com.mt/en/vacancies', source: 'WasteServ Malta' },
  { id: 'wasteserv-133', categorySlug: 'skilled-trades-jobs', title: 'Senior Technical Officer - Electrical Technician', company: 'WasteServ Malta Ltd', location: 'Malta', employmentType: 'See employer listing', closingDate: '2026-12-28', description: 'Vacancy reference 045/2026. See WasteServ’s official vacancy notice for the full duties, eligibility criteria and application instructions.', applyUrl: 'https://wsm.com.mt/en/vacancies?id=133', sourceUrl: 'https://wsm.com.mt/en/vacancies', source: 'WasteServ Malta' },
  { id: 'wasteserv-177', categorySlug: 'full-time-jobs', title: 'Head of Shift - Thermal Treatment Facility', company: 'WasteServ Malta Ltd', location: 'Malta', employmentType: 'See employer listing', closingDate: '2026-12-28', description: 'Vacancy reference 76/2025. See WasteServ’s official vacancy notice for the full duties, eligibility criteria and application instructions.', applyUrl: 'https://wsm.com.mt/en/vacancies?id=177', sourceUrl: 'https://wsm.com.mt/en/vacancies', source: 'WasteServ Malta' },

  // EMCS
  { id: 'emcs-hr-operations', categorySlug: 'finance-legal-jobs', title: 'Associate - HR Operations', company: 'EMCS', location: 'Mriehel, Malta', employmentType: 'Full-time', description: 'Support employee onboarding, payroll coordination, relocation support and HR operations. Malta-based role open to suitably qualified EU nationals with local experience.', applyUrl: 'https://www.emcs.com.mt/hr-operations/', sourceUrl: 'https://www.emcs.com.mt/careers/', source: 'EMCS' },
  { id: 'emcs-manager-tax', categorySlug: 'finance-legal-jobs', title: 'Manager Tax', company: 'EMCS', location: 'Mriehel, Malta', employmentType: 'Full-time / reduced working week', description: 'Management role contributing to tax compliance and advisory projects, with responsibility for strengthening technical expertise and mentoring team members.', applyUrl: 'https://www.emcs.com.mt/manager-tax/', sourceUrl: 'https://www.emcs.com.mt/careers/', source: 'EMCS' },
  { id: 'emcs-assistant-manager-tax', categorySlug: 'finance-legal-jobs', title: 'Assistant Manager Tax', company: 'EMCS', location: 'Mriehel, Malta', employmentType: 'Full-time / reduced working week', description: 'Tax role supporting compliance and advisory projects for a portfolio of local and international clients.', applyUrl: 'https://www.emcs.com.mt/assistant-manager-tax/', sourceUrl: 'https://www.emcs.com.mt/careers/', source: 'EMCS' },
  { id: 'emcs-research-interviewers', categorySlug: 'part-time-jobs', title: 'Research Interviewers', company: 'EMCS', location: 'Mriehel, Malta', employmentType: 'Flexible / short-term', description: 'Flexible, short-term opportunity to work as a research interviewer on a project.', applyUrl: 'https://www.emcs.com.mt/careers/research-interviewers/', sourceUrl: 'https://www.emcs.com.mt/careers/', source: 'EMCS' },
];

// External/imported vacancies expire 30 days after SUQ imports them, regardless
// of the employer's original posting date. This only applies to this external feed.
function withImportExpiry(job) {
  const importedAt = job.importedAt || JOBS_IMPORTED_AT;
  const importedAtTime = Date.parse(`${importedAt}T00:00:00.000Z`);
  const expiresAt = new Date(importedAtTime + IMPORTED_JOB_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  return { ...job, isImported: true, importedAt, expiresAt };
}

function isOpen(job) {
  const importedAt = job.importedAt || JOBS_IMPORTED_AT;
  const importedAtTime = Date.parse(`${importedAt}T00:00:00.000Z`);
  const importExpiryTime = importedAtTime + IMPORTED_JOB_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const withinImportWindow = Number.isFinite(importedAtTime) && Date.now() < importExpiryTime;
  const beforeEmployerDeadline = !job.closingDate || job.closingDate >= new Date().toISOString().slice(0, 10);
  return withinImportWindow && beforeEmployerDeadline;
}

router.get('/', (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const pageSize = 10;
  const search = String(req.query.search || '').trim().toLowerCase().slice(0, 100);
  const jobs = employerJobs
    .filter(isOpen)
    .filter((job) => !req.query.category || req.query.category === 'jobs' || job.categorySlug === req.query.category)
    .filter((job) => !search || [job.title, job.company, job.location, job.description].join(' ').toLowerCase().includes(search))
    .map(withImportExpiry)
    .sort((a, b) => {
      const aDate = a.datePosted || a.closingDate || '';
      const bDate = b.datePosted || b.closingDate || '';
      return bDate.localeCompare(aDate);
    });

  const total = jobs.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = (page - 1) * pageSize;

  res.json({
    jobs: jobs.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    pages,
    checkedAt: JOBS_CHECKED_AT,
    attribution: 'Vacancies sourced directly from employer career pages. Applications are handled by the original employer.',
  });
});

router.get('/:id', (req, res) => {
  const job = employerJobs.find((item) => item.id === req.params.id && isOpen(item));
  if (!job) return res.status(404).json({ message: 'Job vacancy not found or no longer available.' });
  res.json({ job: withImportExpiry(job), checkedAt: JOBS_CHECKED_AT });
});

router.getCategoryCounts = () => employerJobs.filter(isOpen).reduce((counts, job) => {
  counts[job.categorySlug] = (counts[job.categorySlug] || 0) + 1;
  return counts;
}, {});

module.exports = router;
