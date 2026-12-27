import { Suspense } from "react";
import { Loading } from "@/app/components/Page";
import { ProfileView } from "@/app/components/ProfileView";

export default function ProfilePage({ params }: PageProps<"/u/[username]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Someone params={params} />
    </Suspense>
  );
}

async function Someone({ params }: { params: Promise<{ username: string }> }) {
  return <ProfileView username={decodeURIComponent((await params).username)} />;
}
