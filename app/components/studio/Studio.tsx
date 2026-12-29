"use client";

import dynamic from "next/dynamic";

/** The camera is a lot of code, so it only loads for people who open it. */
export const Studio = dynamic(() => import("@/app/components/studio/Room"), { ssr: false });
