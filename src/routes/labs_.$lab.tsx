import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/labs_/$lab')({
  head: ({ params }) => meta('/labs/' + params.lab),
  component: function PublicPage() {
    let params = Route.useParams();
    return <Page path={'/labs/' + params.lab} />;
  }
});
