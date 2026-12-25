"use client";

import Header from "@/components/landing-page/header";
import HeroSection from "@/components/landing-page/hero-section";
import ThreeStepsSection from "@/components/landing-page/three-steps-section";
import FeaturesSection from "@/components/landing-page/features-section";
import ComparisonSection from "@/components/landing-page/comparison-section";
import PricingSection from "@/components/landing-page/pricing-section";
import FaqSection from "@/components/landing-page/faq-section";
import Footer from "@/components/landing-page/footer";
import BusinessGrowthSection from "@/components/landing-page/business-growth-section";

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-background via-background/60 to-background">
      <Header />
      <HeroSection />
      <ThreeStepsSection />
      <BusinessGrowthSection />
      <FeaturesSection />
      <ComparisonSection />
      <PricingSection />
      <FaqSection />
      <Footer />
    </main>
  );
}
