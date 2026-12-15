import { useState } from 'react';
import { createRoot } from 'react-dom/client';

function App() {
  const [s, setS] = useState({ firstName: '', email: '', plan: '', agree: false, bio: '' });
  const on = (key) => (e) => {
    const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    setS((prev) => ({ ...prev, [key]: v }));
  };
  return (
    <form id="rf" onSubmit={(e) => e.preventDefault()}>
      <label>First name <input name="firstName" value={s.firstName} onChange={on('firstName')} /></label>
      <label>Email <input type="email" name="email" value={s.email} onChange={on('email')} /></label>
      <label>Plan
        <select name="plan" value={s.plan} onChange={on('plan')}>
          <option value="">Choose…</option><option value="free">Free</option><option value="pro">Pro</option>
        </select>
      </label>
      <label><input type="checkbox" name="agree" checked={s.agree} onChange={on('agree')} required /> I agree</label>
      <label>Bio <textarea name="bio" value={s.bio} onChange={on('bio')} /></label>
      <pre id="state">{JSON.stringify(s)}</pre>
    </form>
  );
}

createRoot(document.getElementById('root')).render(<App />);
