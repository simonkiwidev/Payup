import { useState } from 'react';
import { prefs } from '../lib/prefs';
import { Button, inputCls } from '../components/ui';

export default function Welcome({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  return (
    <div className="pt-safe flex min-h-full flex-col bg-primary text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <img src="/logo.png" alt="" width={96} height={96} className="mb-8 h-24 w-24 rounded-[26px] shadow-lg" />
        <h1 className="text-[40px] leading-tight font-extrabold">Welcome to PayUp</h1>
        <p className="mt-2 text-[17px] text-blue-100">Split costs with friends. No ads, no sign-up, every feature free.</p>
        <form
          className="mt-10"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            prefs.setName(name);
            onDone();
          }}
        >
          <label htmlFor="welcome-name" className="mb-2 block text-[17px] font-semibold">
            What's your name?
          </label>
          <input id="welcome-name" autoFocus autoComplete="given-name" className={inputCls + ' text-ink'} placeholder="e.g. Simon" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <p className="mt-2 text-[14px] text-blue-100">Friends will see this name in your groups.</p>
          <Button type="submit" block className="mt-6 bg-white !text-primary" disabled={!name.trim()}>
            Get started
          </Button>
        </form>
      </div>
    </div>
  );
}
