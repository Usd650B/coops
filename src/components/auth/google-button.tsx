import { signInWithGoogle } from "@/app/(auth)/actions";
import { GoogleIcon, SubmitButton } from "./form-bits";

export function GoogleButton({ next }: { next?: string }) {
  return (
    <form action={signInWithGoogle}>
      {next && <input type="hidden" name="next" value={next} />}
      <SubmitButton variant="outline">
        <GoogleIcon />
        Continue with Google
      </SubmitButton>
    </form>
  );
}
