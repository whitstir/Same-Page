"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Past trainings now live on the member Home page. Keeps old links working.
export default function TrainingsPage() {
  const router = useRouter();
  useEffect(() => router.replace("/home/"), [router]);
  return null;
}
