"use client";

import { SignInPage, type Testimonial } from "./sign-in";
import type { ComponentProps } from "react";

const examples: Testimonial[] = [
  {name:"Mia", handle:"Gọi món", avatarSrc:"/signin-1.jpg", text:"I'd like an iced latte, please."},
  {name:"James", handle:"Sân bay", avatarSrc:"/signin-2.jpg", text:"Can I have a window seat?"},
  {name:"Ava", handle:"Phỏng vấn", avatarSrc:"/signin-3.jpg", text:"Tell me about yourself."},
];

export default function VocabTalkSignIn(props: ComponentProps<typeof SignInPage>) {
  return (
    <SignInPage
      title="Chào mừng trở lại"
      description="Đăng nhập để tiếp tục luyện nói và xem lại các buổi học."
      heroImageSrc="/signin-0.jpg"
      testimonials={examples}
      {...props}
    />
  );
}
