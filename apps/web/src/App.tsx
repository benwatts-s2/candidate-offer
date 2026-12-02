import { Navigate, Route, Routes } from 'react-router-dom';
import { DemoCandidateApp, LiveCandidateApp } from './pages/candidate/CandidateApp.tsx';
import { CompanyForm } from './pages/company/CompanyForm.tsx';
import { Home } from './pages/public/Home.tsx';
import { Methodology } from './pages/public/Methodology.tsx';
import { Privacy } from './pages/public/Privacy.tsx';
import { RecruiterApp } from './pages/recruiter/RecruiterApp.tsx';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/methodology" element={<Methodology />} />
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/c/*" element={<LiveCandidateApp />} />
      <Route path="/demo/*" element={<DemoCandidateApp />} />
      <Route path="/company" element={<CompanyForm />} />
      <Route path="/app/*" element={<RecruiterApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
