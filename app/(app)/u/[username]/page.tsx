import { Suspense } from "react";
import { ProfileShape } from "@/app/(app)/u/[username]/loading";
import { ProfileView } from "@/app/components/ProfileView";

export default function ProfilePage(props: PageProps<"/u/[username]">) {
  return (
    <Suspense fallback={<ProfileShape />}>
      <Someone {...props} />
    </Suspense>
  );
}

async function Someone({ params, searchParams }: PageProps<"/u/[username]">) {
  const [{ username }, { show }] = await Promise.all([params, searchParams]);
  return <ProfileView username={decodeURIComponent(username)} show={show} />;
}
