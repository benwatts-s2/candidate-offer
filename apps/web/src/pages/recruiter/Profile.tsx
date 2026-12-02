import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { me, updateMe } from '../../lib/recruiter.ts';

export function Profile() {
  const q = useQuery({ queryKey: ['me'], queryFn: me });
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [photo, setPhoto] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (q.data) {
      setName(q.data.name);
      setPhoto(q.data.photo_url ?? '');
    }
  }, [q.data]);
  return (
    <form
      className="card max-w-lg space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        await updateMe({ name: name.trim(), photo_url: photo.trim() || null });
        await qc.invalidateQueries({ queryKey: ['me'] });
        setSaved(true);
      }}
    >
      <h1 className="h2">Your profile</h1>
      <p className="muted">Candidates see your name and photo on their welcome screen ("Sent to you by …").</p>
      <div>
        <label className="label" htmlFor="p-name">Name</label>
        <input id="p-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} />
      </div>
      <div>
        <label className="label" htmlFor="p-photo">Photo URL (https)</label>
        <input id="p-photo" className="input" type="url" pattern="https://.*" value={photo} onChange={(e) => setPhoto(e.target.value)} />
      </div>
      <button className="btn-primary" type="submit">{saved ? 'Saved' : 'Save'}</button>
    </form>
  );
}
