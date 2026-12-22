import { Lilita_One, Nunito } from "next/font/google";

export const nunito = Nunito({
  subsets: ["latin", "latin-ext"],
  variable: "--font-nunito",
  display: "swap",
});

export const lilita = Lilita_One({
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-lilita",
  display: "swap",
});
