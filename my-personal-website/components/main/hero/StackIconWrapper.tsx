"use client"
import StackIcon from "tech-stack-icons"

type Variant = "light" | "dark" | "grayscale"

export default function StackIconWrapper({ name, variant }: { name: string; variant?: Variant }) {
  return <StackIcon name={name} variant={variant} />
}
