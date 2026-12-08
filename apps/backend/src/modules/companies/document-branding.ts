import { inlineCompanyLogo } from "../invoices/invoice-assets";
import { companiesService } from "./companies.service";

/**
 * Agrega las marcas del pie de la empresa a un documento antes de generarlo, y deja
 * el logo descargado (URL) o leído (archivo local) para que salga en el PDF.
 */
export async function withDocumentBranding<T extends { company: { footerBrands: string | null; logoUrl?: string | null } }>(
  companyId: number,
  detail: T
): Promise<T> {
  const [{ footerBrands }, logoUrl] = await Promise.all([
    companiesService.documentBranding(companyId),
    inlineCompanyLogo(detail.company.logoUrl)
  ]);
  return { ...detail, company: { ...detail.company, footerBrands, logoUrl } };
}
