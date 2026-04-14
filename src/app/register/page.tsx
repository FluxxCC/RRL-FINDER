import { Suspense } from "react"
import { RegisterForm } from "./_form"

export default function RegisterPage() {
  return (
    <Suspense fallback={null}>
      <RegisterForm />
    </Suspense>
  )
}
