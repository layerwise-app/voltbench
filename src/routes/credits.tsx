import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/credits')({
  head: () => meta('/credits'),
  component: function PublicPage() {
    return <Page path={'/credits'} />;
  }
});
