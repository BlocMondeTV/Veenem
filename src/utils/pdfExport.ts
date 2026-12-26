import type { jsPDF } from "jspdf";
import { MEDO_CONFIG } from "../constants";
import { BMT26_OFFICIAL_LOGO_BASE64 } from "./officialLogoBase64";

export interface ExportPdfOptions {
  title?: string;
  topic?: string;
  question?: string;
  response?: string;
  messages?: any[];
  userName?: string;
  status?: string;
  sources?: string[];
  date?: string;
}

/**
 * Génère un document PDF officiel de BlocMonde TV 26 avec logo officiel et identité VEENEM
 * Nom du fichier : VEENEM_Rapport_BlocMondeTV26_YYYY-MM-DD.pdf
 */
export async function exportToPdf(options: ExportPdfOptions): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  let rawResponse = options.response || "";
  if (!rawResponse && options.messages && options.messages.length > 0) {
    rawResponse = options.messages
      .map(
        (m: any) =>
          `[${m.role === "assistant" ? "VEENEM" : (options.userName || "AUTEUR")}] ${m.timestamp ? `(${m.timestamp})` : ""}\n${m.content}`
      )
      .join("\n\n----------------------------------------\n\n");
  }

  // Header Banner Background (Dark Stone)
  doc.setFillColor(28, 25, 23); // #1C1917 Dark stone
  doc.rect(0, 0, pageWidth, 34, "F");

  // Burkina Faso Tricolor Top Stripe (Rouge & Vert)
  doc.setFillColor(239, 43, 45); // #EF2B2D Red
  doc.rect(0, 0, pageWidth / 2, 3, "F");
  doc.setFillColor(0, 158, 73); // #009E49 Green
  doc.rect(pageWidth / 2, 0, pageWidth / 2, 3, "F");

  // Insérer le logo officiel BlocMonde TV 26
  try {
    doc.addImage(BMT26_OFFICIAL_LOGO_BASE64, "PNG", margin, 7, 22, 22);
  } catch (imgErr) {
    console.warn("Logo PDF rendering notice:", imgErr);
  }

  // En-tête professionnel exigé :
  // BLOC MONDE TV 26
  // VEENEM
  const textLeftX = margin + 26;
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("BLOC MONDE TV 26", textLeftX, 15);

  doc.setTextColor(252, 209, 22); // #FCD116 Gold
  doc.setFontSize(12);
  doc.text("VEENEM", textLeftX, 22);

  doc.setTextColor(214, 211, 209); // #D6D3D1
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text("Plateforme d'Information & d'Analyse Souveraine • Ouagadougou", textLeftX, 28);

  // Date et métadonnées à droite
  const now = new Date();
  const dateStr = options.date || now.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  doc.setFontSize(8);
  doc.setTextColor(220, 220, 220);
  doc.text(dateStr, pageWidth - margin, 15, { align: "right" });
  doc.setTextColor(252, 209, 22);
  doc.text("Patriotisme a vie • Burkina Faso", pageWidth - margin, 22, { align: "right" });
  doc.setTextColor(180, 180, 180);
  doc.text("Édition Certifiée BMT26", pageWidth - margin, 28, { align: "right" });

  let cursorY = 42;

  // Status Badge if available
  if (options.status) {
    const isVerified = options.status.toUpperCase().includes("CONFIRM") || options.status.toUpperCase().includes("VÉRIFIÉ");
    const isFalse = options.status.toUpperCase().includes("FAUSS") || options.status.toUpperCase().includes("INFOX") || options.status.toUpperCase().includes("DÉMENTI");
    
    if (isVerified) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
      doc.setTextColor(6, 95, 70);
    } else if (isFalse) {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(239, 68, 68);
      doc.setTextColor(153, 27, 27);
    } else {
      doc.setFillColor(254, 243, 199);
      doc.setDrawColor(245, 158, 11);
      doc.setTextColor(146, 64, 14);
    }

    doc.roundedRect(margin, cursorY, contentWidth, 9, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`STATUT DE L'INFORMATION : ${options.status.toUpperCase()}`, margin + 4, cursorY + 6);
    cursorY += 14;
  }

  // Question / Subject Box
  if (options.question || options.topic) {
    const qText = options.question || options.topic || "";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const splitQ = doc.splitTextToSize(qText, contentWidth - 8);
    const qLineHeight = 4.4;
    const boxHeight = Math.max(14, 9 + splitQ.length * qLineHeight);

    doc.setFillColor(245, 245, 244);
    doc.setDrawColor(220, 220, 220);
    doc.roundedRect(margin, cursorY, contentWidth, boxHeight, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(80, 80, 80);
    doc.text(options.topic ? `THÉMATIQUE : ${options.topic.toUpperCase()}` : "DEMANDE / QUESTION DU CITOYEN :", margin + 4, cursorY + 5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(20, 20, 20);
    splitQ.forEach((line: string, idx: number) => {
      doc.text(line, margin + 4, cursorY + 10 + idx * qLineHeight);
    });
    cursorY += boxHeight + 5;
  }

  // Response Section Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(28, 25, 23);
  doc.text("RAPPORT D'ANALYSE & INFORMATIONS CERTIFIÉES", margin, cursorY);
  cursorY += 6;

  // Thin separator
  doc.setDrawColor(239, 43, 45); // Red accent line
  doc.setLineWidth(0.8);
  doc.line(margin, cursorY, margin + 45, cursorY);
  doc.setDrawColor(220, 220, 220);
  doc.setLineWidth(0.2);
  doc.line(margin + 45, cursorY, margin + contentWidth, cursorY);
  cursorY += 6;

  // Response Body text - clean markdown tags
  const cleanBody = (rawResponse || options.response || "")
    .replace(/^#+\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(40, 40, 40);

  const lines = doc.splitTextToSize(cleanBody, contentWidth);
  const lineHeight = 4.8;

  for (let i = 0; i < lines.length; i++) {
    if (cursorY + lineHeight > pageHeight - 25) {
      // Add new page
      addFooter(doc, pageWidth, pageHeight, margin);
      doc.addPage();
      // Mini header for subsequent pages
      doc.setFillColor(28, 25, 23);
      doc.rect(0, 0, pageWidth, 12, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      doc.text("Veenem — Rapport d'Analyse (Suite)", margin, 8);
      cursorY = 20;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.setTextColor(40, 40, 40);
    }
    doc.text(lines[i], margin, cursorY);
    cursorY += lineHeight;
  }

  // Sources if available
  if (options.sources && options.sources.length > 0) {
    cursorY += 4;
    if (cursorY > pageHeight - 35) {
      addFooter(doc, pageWidth, pageHeight, margin);
      doc.addPage();
      cursorY = 20;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(28, 25, 23);
    doc.text("SOURCES CONSULTÉES :", margin, cursorY);
    cursorY += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 80);
    options.sources.forEach((s) => {
      const wrappedSource = doc.splitTextToSize(`• ${s}`, contentWidth - 6);
      wrappedSource.forEach((line: string) => {
        if (cursorY > pageHeight - 24) {
          addFooter(doc, pageWidth, pageHeight, margin);
          doc.addPage();
          cursorY = 20;
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(80, 80, 80);
        }
        doc.text(line, margin + 3, cursorY);
        cursorY += 4;
      });
    });
  }

  // Footer on final page
  addFooter(doc, pageWidth, pageHeight, margin);

  // Save PDF file with official naming
  const dateFormatted = now.toISOString().slice(0, 10);
  const fileName = `VEENEM_Rapport_BlocMondeTV26_${dateFormatted}.pdf`;
  doc.save(fileName);
}

function addFooter(doc: jsPDF, pageWidth: number, pageHeight: number, margin: number) {
  const footerY = pageHeight - 16;
  doc.setDrawColor(220, 220, 220);
  doc.setLineWidth(0.3);
  doc.line(margin, footerY, pageWidth - margin, footerY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(28, 25, 23);
  doc.text("BLOC MONDE TV 26 • VEENEM", margin, footerY + 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text("Veenem, l'intelligence au service de l'information. — BlocMonde TV 26", margin, footerY + 9);

  doc.setFontSize(7.5);
  doc.setTextColor(140, 140, 140);
  doc.text("Document officiel certifié conforme aux règles BMT26", pageWidth - margin, footerY + 7, { align: "right" });
}
