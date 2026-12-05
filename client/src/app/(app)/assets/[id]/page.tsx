"use client";
import { useParams } from "next/navigation";
import { AssetDetail } from "@/features/assets/AssetDetail";

export default function AssetPage() {
  const { id } = useParams<{ id: string }>();
  return <AssetDetail id={id} />;
}
