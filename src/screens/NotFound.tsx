import { Link } from 'react-router-dom';
import { EmptyState, Header, Screen } from '../components/ui';

export default function NotFound({ title = 'Page not found', body }: { title?: string; body?: string }) {
  return (
    <Screen>
      <Header back="/" />
      <EmptyState
        emoji="🧭"
        title={title}
        body={body ?? "We couldn't find that. It may have been deleted, or you're not in this group on this device."}
        action={
          <Link to="/" className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-white">
            Go to my groups
          </Link>
        }
      />
    </Screen>
  );
}
