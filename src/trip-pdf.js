import { jsPDF } from 'jspdf';

export function makeTripPDF(canvas) {
  const pdf = new jsPDF({ compress: true, unit: 'mm', format: 'a4' });
  pdf.addImage(canvas, 'PNG', 14, 14, 182, canvas.height * 182 / canvas.width);
  return pdf.output('blob');
}
