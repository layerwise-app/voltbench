import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/labs')({
  head: () => meta('/labs'),
  component: function PublicPage() {
    return <Page path={'/labs'} />;
  }
});
