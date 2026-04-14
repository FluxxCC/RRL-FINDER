import { Suspense } from "react"
import { AdminLoginForm } from "./_form"

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginForm />
    </Suspense>
  )
}
