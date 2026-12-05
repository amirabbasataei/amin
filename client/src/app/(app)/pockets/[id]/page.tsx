"use client";
import { useParams } from "next/navigation";
import { PocketDetail } from "@/features/pockets/PocketDetail";

export default function PocketPage() {
  const { id } = useParams<{ id: string }>();
  return <PocketDetail id={id} />;
}
