import { createFileRoute } from '@tanstack/react-router';
import { meta, Page } from '~/bench/Pages';
export const Route = createFileRoute('/parts_/$part')({
  head: ({ params }) => meta('/parts/' + params.part),
  component: function PublicPage() {
    let params = Route.useParams();
    return <Page path={'/parts/' + params.part} />;
  }
});
