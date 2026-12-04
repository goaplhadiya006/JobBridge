import { api } from "@/services/api";

export interface PortfolioProject {
  id: string; title: string; description: string; role: string; technologies: string[];
  repositoryUrl?: string; liveDemoUrl?: string; screenshots: string[];
}
export interface PortfolioCredential { id: string; title: string; issuer: string; date: string; description: string; url?: string }
export interface PortfolioData {
  _id?: string; slug: string; isPublic: boolean; introduction: string;
  projects: PortfolioProject[]; certifications: PortfolioCredential[]; achievements: PortfolioCredential[];
  createdAt?: string; updatedAt?: string;
}
export interface PortfolioCandidate { name: string; headline?: string; skills: string[] }
export const emptyPortfolio = (slug = "my-portfolio"): PortfolioData => ({ slug, isPublic: false, introduction: "", projects: [], certifications: [], achievements: [] });
export const getMyPortfolio = async () => (await api.get<{ portfolio: PortfolioData | null; candidate: PortfolioCandidate }>("/portfolios/me")).data;
export const saveMyPortfolio = async (portfolio: PortfolioData) => {
  const { _id: _privateId, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = portfolio;
  return (await api.put<{ portfolio: PortfolioData }>("/portfolios/me", input)).data.portfolio;
};
export const getPublicPortfolio = async (slug: string) => (await api.get<{ portfolio: PortfolioData; candidate: PortfolioCandidate }>(`/portfolios/${encodeURIComponent(slug)}`)).data;
