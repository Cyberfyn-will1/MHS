import { redirect } from "next/navigation";
import { readExistingProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export default async function StudyRedirectPage() {
  const profile = await readExistingProfile();
  const slug = profile?.lastSubjectSlug ?? "physics-olevel";
  const mode = profile?.lastMode ?? "summary";
  redirect(`/study/${slug}?mode=${mode}`);
}
