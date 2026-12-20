import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";

interface ContractSection {
  heading: string;
  paragraphs: string[];
}

interface FictionalContract {
  filename: string;
  title: string;
  subtitle: string;
  pages: ContractSection[][];
}

const FICTIONAL_CONTRACTS: FictionalContract[] = [
  {
    filename: "fictional-mutual-nda.pdf",
    title: "MUTUAL NON-DISCLOSURE AGREEMENT",
    subtitle:
      "FICTIONAL SAMPLE CONTRACT FOR EDUCATIONAL TESTING ONLY — NOT LEGAL ADVICE",
    pages: [
      [
        {
          heading: "Parties and Effective Date",
          paragraphs: [
            'This Mutual Non-Disclosure Agreement ("Agreement") is entered into as of March 15, 2026 ("Effective Date"), by and between Meridian Cloud Systems, Inc., a Delaware corporation with its principal office at 420 Harbor View Avenue, Suite 900, Seattle, WA 98101 ("Meridian"), and Northstar Analytics LLC, a Colorado limited liability company with its principal office at 1850 Larimer Street, Floor 6, Denver, CO 80202 ("Northstar"). Meridian and Northstar are each referred to individually as a "Party" and collectively as the "Parties."',
            'Purpose. The Parties wish to explore a potential commercial partnership involving enterprise data-reporting software ("Business Purpose") and, in connection with that evaluation, may disclose certain confidential business, financial, or technical information to one another.',
          ],
        },
        {
          heading: "1. Definition of Confidential Information",
          paragraphs: [
            '1.1 Scope. "Confidential Information" means any non-public information disclosed by one Party ("Disclosing Party") to the other Party ("Receiving Party") in written, electronic, or oral form that is designated as confidential at the time of disclosure or that a reasonable businessperson would understand to be confidential given the nature of the information and the circumstances of disclosure. Confidential Information includes, without limitation, product roadmaps, software architecture, pricing schedules, customer lists, security audit summaries, and financial projections.',
            "1.2 Oral Disclosures. If Confidential Information is disclosed orally or visually, the Disclosing Party shall identify it as confidential at the time of disclosure and confirm its confidential nature in writing within fifteen (15) calendar days after the initial disclosure.",
          ],
        },
        {
          heading: "2. Exclusions from Confidential Information",
          paragraphs: [
            "Confidential Information does not include information that the Receiving Party can demonstrate by written records: (a) was already publicly available at the time of disclosure or becomes publicly available through no wrongful act of the Receiving Party; (b) was rightfully in the Receiving Party's possession without confidentiality restrictions prior to receipt from the Disclosing Party; (c) is lawfully received from a third party without breach of any confidentiality obligation; or (d) is independently developed by personnel of the Receiving Party who had no access to the Disclosing Party's Confidential Information.",
          ],
        },
      ],
      [
        {
          heading: "3. Obligations of the Receiving Party",
          paragraphs: [
            "3.1 Protection Standard. The Receiving Party shall protect the Disclosing Party's Confidential Information using at least the same degree of care it uses to protect its own confidential information of similar sensitivity, and in no event less than a commercially reasonable standard of care.",
            "3.2 Limited Use and Access. The Receiving Party shall use Confidential Information solely to evaluate and pursue the Business Purpose. Access to Confidential Information shall be restricted to the Receiving Party's employees, officers, directors, legal counsel, and financial advisors who have a strict need to know and who are bound by written confidentiality obligations at least as protective as this Agreement.",
            "3.3 Compelled Disclosure. If the Receiving Party is legally compelled by subpoena, court order, or regulatory demand to disclose Confidential Information, it shall, to the extent legally permitted, provide prompt written notice to the Disclosing Party within three (3) business days so the Disclosing Party may seek a protective order or other appropriate remedy.",
          ],
        },
        {
          heading: "4. Term and Survival of Confidentiality",
          paragraphs: [
            "4.1 Agreement Term. This Agreement commences on the Effective Date and remains in effect for two (2) years, unless earlier terminated by either Party upon thirty (30) calendar days' prior written notice to the other Party.",
            "4.2 Survival Period. Each Party's confidentiality obligations with respect to Confidential Information disclosed during the term of this Agreement shall survive expiration or termination for a period of three (3) years from the date of disclosure, except that obligations regarding trade secrets shall continue for so long as such information remains a trade secret under applicable law.",
          ],
        },
        {
          heading: "5. Return or Destruction of Materials",
          paragraphs: [
            "Upon written request by the Disclosing Party, or upon termination of this Agreement, the Receiving Party shall within ten (10) business days return or securely destroy all tangible and electronic copies of Confidential Information and certify such destruction in writing. Automated archival backups retained in the ordinary course of disaster-recovery operations are exempt from immediate erasure, provided they remain subject to the confidentiality obligations herein until overwritten.",
          ],
        },
      ],
      [
        {
          heading: "6. No License, Warranty, or Obligation to Proceed",
          paragraphs: [
            "6.1 Ownership. All Confidential Information remains the sole and exclusive property of the Disclosing Party. Nothing in this Agreement grants any license, ownership interest, or right under any patent, copyright, trademark, or trade secret.",
            '6.2 As-Is Basis. ALL CONFIDENTIAL INFORMATION IS PROVIDED "AS IS," WITHOUT ANY WARRANTY, EXPRESS OR IMPLIED, REGARDING ITS ACCURACY OR COMPLETENESS. Neither Party is obligated under this Agreement to enter into any subsequent commercial transaction.',
          ],
        },
        {
          heading: "7. Remedies and Governing Law",
          paragraphs: [
            "7.1 Injunctive Relief. The Parties acknowledge that an unauthorized disclosure or misuse of Confidential Information may cause irreparable harm for which monetary damages would be inadequate. Accordingly, the Disclosing Party may seek injunctive or other equitable relief in any court of competent jurisdiction without the requirement to post a bond.",
            "7.2 Governing Law and Venue. This Agreement is governed by and construed in accordance with the laws of the State of Delaware, without regard to its conflict-of-laws principles. Any legal action arising out of this Agreement shall be brought exclusively in the state or federal courts located in New Castle County, Delaware.",
          ],
        },
        {
          heading: "8. Miscellaneous and Signatures",
          paragraphs: [
            "8.1 Entire Agreement and Amendments. This Agreement constitutes the entire understanding between the Parties concerning its subject matter and supersedes all prior discussions. Any amendment must be in writing and signed by authorized representatives of both Parties.",
            "IN WITNESS WHEREOF, the Parties have executed this fictional sample Agreement as of the Effective Date.",
            "Meridian Cloud Systems, Inc. — Signed by: Elena Vance, Chief Operating Officer (Fictional)",
            "Northstar Analytics LLC — Signed by: Marcus Chen, Managing Partner (Fictional)",
          ],
        },
      ],
    ],
  },
  {
    filename: "fictional-master-services-agreement.pdf",
    title: "MASTER SERVICES AGREEMENT",
    subtitle:
      "FICTIONAL SAMPLE CONTRACT FOR EDUCATIONAL TESTING ONLY — NOT LEGAL ADVICE",
    pages: [
      [
        {
          heading: "Parties and Effective Date",
          paragraphs: [
            'This Master Services Agreement ("MSA") is made effective as of April 1, 2026 ("Effective Date"), by and between Harborline Consulting Group LLC, a New York limited liability company located at 250 Hudson Street, Suite 1200, New York, NY 10013 ("Provider"), and Crescent Retail Corp., an Illinois corporation located at 310 West Monroe Street, Suite 800, Chicago, IL 60606 ("Client").',
            '1. Scope of Services. Provider will perform professional software implementation, data-migration, and advisory services ("Services") as described in one or more written Statements of Work ("SOW") executed by both Parties and referencing this MSA. In the event of a conflict between this MSA and an SOW, this MSA controls unless the SOW expressly states that it overrides a specific section of this MSA.',
          ],
        },
        {
          heading: "2. Fees, Invoicing, and Payment Terms",
          paragraphs: [
            "2.1 Fees and Expenses. Client shall pay Provider the fees set forth in each applicable SOW. Pre-approved, reasonable travel and out-of-pocket expenses will be reimbursed at actual cost upon submission of itemized receipts.",
            "2.2 Payment Schedule. Provider shall invoice Client monthly in arrears. Undisputed invoice amounts are due within thirty (30) calendar days of the invoice date (Net 30). Client must notify Provider in writing of any good-faith invoice dispute within fifteen (15) calendar days of receipt, specifying the disputed line items.",
            "2.3 Late Payments. Overdue undisputed balances accrue interest at the lesser of 1.25% per month or the maximum rate permitted by applicable law. If any undisputed invoice remains unpaid for more than forty-five (45) calendar days past its due date after written notice, Provider may suspend Services until payment is received.",
          ],
        },
      ],
      [
        {
          heading: "3. Intellectual Property Rights",
          paragraphs: [
            '3.1 Client Deliverables. Upon full payment of all applicable fees for a given SOW, Client shall own all right, title, and interest in and to the custom software configurations, documentation, and work product created specifically for Client under that SOW ("Deliverables"), excluding Provider Background IP.',
            '3.2 Provider Background IP. Provider retains sole ownership of all pre-existing tools, methodologies, code libraries, templates, and general know-how developed by Provider outside this MSA ("Provider Background IP"). To the extent Provider embeds any Provider Background IP into a Deliverable, Provider grants Client a non-exclusive, perpetual, worldwide, royalty-free license to use such Provider Background IP solely as part of the Deliverable for Client\'s internal business operations.',
            "3.3 Client Data. Client retains exclusive ownership of all business records, customer data, and materials supplied to Provider. Provider may process Client Data solely to perform the Services.",
          ],
        },
        {
          heading: "4. Confidentiality and Data Security",
          paragraphs: [
            "4.1 Confidentiality. Each Party agrees to maintain the other Party's non-public business, financial, and technical information in strict confidence during the term of this MSA and for five (5) years following termination.",
            "4.2 Security Measures. Provider shall maintain administrative, technical, and physical safeguards designed to protect Client Data against unauthorized access, including encryption in transit and at rest. Provider shall notify Client within forty-eight (48) hours of confirming any security incident affecting Client Data.",
          ],
        },
      ],
      [
        {
          heading: "5. Warranties and Indemnification",
          paragraphs: [
            "5.1 Service Warranty. Provider warrants that it will perform the Services in a professional and workmanlike manner consistent with generally accepted industry standards. Client's exclusive remedy for a breach of this warranty, if reported in writing within thirty (30) calendar days of delivery, is for Provider to re-perform the non-conforming Services at no additional charge.",
            "5.2 IP Infringement Indemnity. Provider shall defend and indemnify Client against any third-party claim alleging that a Deliverable, as delivered by Provider and used in accordance with this MSA, directly infringes a United States patent, copyright, or trade secret, provided Client gives prompt written notice and reasonable cooperation.",
          ],
        },
        {
          heading: "6. Limitation of Liability",
          paragraphs: [
            "6.1 Exclusion of Indirect Damages. EXCEPT FOR BREACHES OF CONFIDENTIALITY OR INDEMNIFICATION OBLIGATIONS UNDER SECTION 5.2, NEITHER PARTY SHALL BE LIABLE TO THE OTHER FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, OR FOR ANY LOSS OF PROFITS OR REVENUE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES.",
            "6.2 Liability Cap. EXCEPT FOR A PARTY'S PAYMENT OBLIGATIONS, BREACH OF CONFIDENTIALITY, OR GROSS NEGLIGENCE, EACH PARTY'S AGGREGATE LIABILITY ARISING OUT OF OR RELATED TO THIS MSA SHALL NOT EXCEED THE TOTAL FEES PAID OR PAYABLE BY CLIENT TO PROVIDER UNDER THE APPLICABLE SOW DURING THE TWELVE (12) MONTHS IMMEDIATELY PRECEDING THE EVENT GIVING RISE TO LIABILITY.",
          ],
        },
      ],
      [
        {
          heading: "7. Term and Termination",
          paragraphs: [
            "7.1 Initial Term and Renewal. This MSA begins on the Effective Date and continues for an initial term of one (1) year, after which it automatically renews for successive one-year periods unless either Party provides written notice of non-renewal at least sixty (60) calendar days prior to the end of the then-current term.",
            "7.2 Termination for Cause. Either Party may terminate this MSA or an affected SOW if the other Party commits a material breach and fails to cure such breach within thirty (30) calendar days after receiving written notice describing the breach in reasonable detail.",
            "7.3 Termination for Convenience. Client may terminate an active SOW for convenience upon forty-five (45) calendar days' prior written notice to Provider, provided Client pays Provider for all Services performed and non-cancellable expenses incurred through the effective date of termination.",
          ],
        },
        {
          heading: "8. Governing Law, Assignment, and Execution",
          paragraphs: [
            "8.1 Governing Law. This MSA is governed by the laws of the State of New York, excluding its conflict-of-laws rules. Any dispute not resolved through good-faith executive negotiation within thirty (30) calendar days shall be submitted to binding arbitration in New York, New York under the Commercial Arbitration Rules of the American Arbitration Association.",
            "8.2 Assignment. Neither Party may assign this MSA without the other Party's prior written consent, except in connection with a merger, acquisition, or sale of substantially all of its assets.",
            "IN WITNESS WHEREOF, the Parties have executed this fictional sample Master Services Agreement as of the Effective Date.",
            "Harborline Consulting Group LLC — Signed by: David Morales, Principal (Fictional)",
            "Crescent Retail Corp. — Signed by: Priya Nair, VP of Operations (Fictional)",
          ],
        },
      ],
    ],
  },
];

function writeContractPdf(contract: FictionalContract, outputDir: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const outPath = path.join(outputDir, contract.filename);
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 56, bottom: 36, left: 64, right: 64 },
      autoFirstPage: false,
      info: {
        Title: contract.title,
        Author: "LexPilot AI Educational Sample Generator",
        Subject: "Fictional sample legal contract for educational testing only",
      },
    });

    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const totalPages = contract.pages.length;

    contract.pages.forEach((sections, index) => {
      const pageNum = index + 1;
      doc.addPage();

      if (pageNum === 1) {
        doc
          .font("Helvetica-Bold")
          .fontSize(16)
          .fillColor("#111827")
          .text(contract.title, { align: "center" });
        doc.moveDown(0.35);
        doc
          .font("Helvetica-Oblique")
          .fontSize(9)
          .fillColor("#6B7280")
          .text(contract.subtitle, { align: "center" });
        doc.moveDown(1.2);
      } else {
        doc
          .font("Helvetica")
          .fontSize(8.5)
          .fillColor("#6B7280")
          .text(`${contract.title} — Fictional Educational Sample`, {
            align: "right",
          });
        doc.moveDown(1);
      }

      for (const section of sections) {
        doc
          .font("Helvetica-Bold")
          .fontSize(11.5)
          .fillColor("#111827")
          .text(section.heading);
        doc.moveDown(0.4);

        for (const para of section.paragraphs) {
          doc
            .font("Helvetica")
            .fontSize(10.5)
            .fillColor("#1F2937")
            .text(para, { align: "left", lineGap: 3 });
          doc.moveDown(0.65);
        }

        doc.moveDown(0.35);
      }

      doc
        .font("Helvetica")
        .fontSize(9)
        .fillColor("#6B7280")
        .text(`Page ${pageNum} of ${totalPages}`, 64, doc.page.height - 56, {
          width: doc.page.width - 128,
          height: 16,
          align: "center",
          lineBreak: false,
        });
    });

    doc.end();
    stream.on("finish", () => resolve(outPath));
    stream.on("error", reject);
  });
}

async function main() {
  const outputDir = path.resolve(process.cwd(), "../sample-contracts");
  fs.mkdirSync(outputDir, { recursive: true });

  for (const contract of FICTIONAL_CONTRACTS) {
    const filePath = await writeContractPdf(contract, outputDir);
    const stats = fs.statSync(filePath);
    console.log(
      `Generated ${path.relative(path.resolve(process.cwd(), ".."), filePath)} (${contract.pages.length} pages, ${stats.size} bytes)`,
    );
  }
}

main().catch((err) => {
  console.error("Failed to generate sample contracts:", err);
  process.exit(1);
});
