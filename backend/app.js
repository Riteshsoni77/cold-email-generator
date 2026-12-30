import express from "express";
import "dotenv/config";
import { ChatGroq } from "@langchain/groq";
import { CheerioWebBaseLoader } from "@langchain/community/document_loaders/web/cheerio";
import { PromptTemplate } from "@langchain/core/prompts";
import { JsonOutputParser } from "@langchain/core/output_parsers";
import { ChromaClient } from "chromadb";
import { DefaultEmbeddingFunction } from "@chroma-core/default-embed";
import fs from "fs";
import csv from "csv-parser";
import cors from "cors";



const app = express();
app.use(cors());
app.use(express.json());





function createLlm() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim() || "openai/gpt-oss-120b";

  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY environment variable");
  }

  return new ChatGroq({
    apiKey,
    model,
    temperature: 0,
    maxTokens: 1200,
  });
}

const chromaClient = new ChromaClient({
  path: process.env.CHROMA_URL || "http://localhost:8000",
});

const embeddingFunction = new DefaultEmbeddingFunction();

const jobExtractionPrompt = PromptTemplate.fromTemplate(`

        ### SCRAPED TEXT FROM WEBSITE:
        {page_data}
        ### INSTRUCTION:
        The scraped text is from the career's page of a website.
        Your job is to extract the job postings and return them in JSON format containing the 
        following keys: "role", "experience", "skills" and "description".
        Keep "description" under 80 words.
        Only return the valid JSON.
        ### VALID JSON (NO PREAMBLE):    
        
`);
const emailPrompt = PromptTemplate.fromTemplate(`

        ### JOB DESCRIPTION:
        {job_description}
        
        ### INSTRUCTION:
        You are Ritesh soni, a business development executive at AtliQ. AtliQ is an AI & Software Consulting company dedicated to facilitating
        the seamless integration of business processes through automated tools. 
        Over our experience, we have empowered numerous enterprises with tailored solutions, fostering scalability, 
        process optimization, cost reduction, and heightened overall efficiency. 
        Your job is to write a cold email to the client regarding the job mentioned above describing the capability of AtliQ 
        in fulfilling their needs.
        Also add the most relevant ones from the following links to showcase Atliq's portfolio: {link_list}
        Remember you are Ritesh soni, BDE at AtliQ. 
        Do not provide a preamble.
        ### EMAIL (NO PREAMBLE):
        
      
`);



async function getjobdata(url) {

  try {

    const loader = new CheerioWebBaseLoader(url);

    const docs = await loader.load();
    const pageData = docs[0]?.pageContent.replace(/\s+/g, " ").trim();
    if (!pageData) {
      throw new Error("No text found on page");
    }

    const chain = jobExtractionPrompt
      .pipe(createLlm())
      .pipe(new JsonOutputParser());

    const result = await chain.invoke({ page_data: pageData.slice(0, 8000) });

    const jobs = [result].flat().filter((job) => job?.role);
    const job = jobs[0];
    if (!job?.role) {
      throw new Error("No job found");
    }

    console.log("Job Data:", job);

    return job;
  } catch (error) {
    console.error("Error fetching job data:", error);
    throw error;
  }
}




app.get("/getjobdata", async (req, res) => {
  try {
    const url = req.query.url;

    if (!url) {
      return res.status(400).json({
        error: "Missing url parameter"
      });
    }

    const loader = new CheerioWebBaseLoader(url);

    const docs = await loader.load();
    const pageData = docs[0]?.pageContent.replace(/\s+/g, " ").trim();
    if (!pageData) {
      return res.status(422).json({ error: "No text found on page" });
    }

    const chain = jobExtractionPrompt
      .pipe(createLlm())
      .pipe(new JsonOutputParser());

    const result = await chain.invoke({ page_data: pageData.slice(0, 8000) });

    const jobs = [result].flat().filter((job) => job?.role);
    const job = jobs[0];
    if (!job?.role) {
      return res.status(422).json({ error: "No job found" });
    }

    return res.status(200).json({ success: true, data: job });

  } catch (error) {
    console.error("Error fetching job data:", error);

    return res.status(500).json({
      error: "Failed to fetch job data"
    });
  }
});





async function importCSVToChroma(filePath, collectionName) {

  try {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const records = [];

    const stream = fs.createReadStream(filePath);

    for await (const row of stream.pipe(csv())) {
      records.push(row);
    }
    console.log("CSV Records:", records.length);

    const collection = await chromaClient.getOrCreateCollection({
      name: collectionName,
      embeddingFunction,
    });


    const ids = [];
    const documents = [];
    const metadatas = [];

    records.forEach((row, index) => {

      ids.push(`id_${index}`);

      // Text that ChromaDB will convert into embeddings
      documents.push(
        `${row.Techstack} ${row.Links}`
      );

      metadatas.push({
        techstack: row.Techstack || "unknown",
        link: row.Links || "",
      });

    });

    await collection.upsert({
      ids,
      documents,
      metadatas,
    });

    console.log(`Successfully imported ${records.length} records.`);
    console.log(records);
  } catch (error) {
    console.error("Error importing CSV to ChromaDB:", error.message);
    throw error;
  }
}

// importCSVToChroma('./my_portfolio-2.csv', 'job_collection');

// to query the collection:

// async function queryChromaDB() {

//     const collection = await chromaClient.getCollection({
//         name: "job_collection",
//         embeddingFunction,
//     });

//     const results = await collection.query({
//         queryTexts: ["React frontend developer"],
//         nResults: 3,
//     });

//     console.log("Results:");
//     console.dir(results, { depth: null });
// }

// await queryChromaDB();

// getjobdata("https://americanchase.keka.com/careers/jobdetails/172624");


app.get("/generate-email", async (req, res) => {

  try {
    const url = req.query.url;
    console.log("query:", req.query);
    if (!url) return res.status(400).json({ error: "url is required" });
    const job = await getjobdata(url);

    const collection = await chromaClient.getCollection({
      name: "job_collection",
      embeddingFunction,
    });

    const results = await collection.query({
      queryTexts: [job.description],
      nResults: 3,
    });

  

     const link_list = (results.metadatas?.[0] ?? [])
  .map((m) => m?.link)   // match your stored key: link, links or Links
  .filter(Boolean)
  .join(", ");

console.log("metadata:", results.metadatas, "links:", link_list);
    const chain = emailPrompt.pipe(createLlm());

    const emailResult = await chain.invoke({ job_description: job.description, link_list });

    
    return res.status(200).json({ success: true, email: emailResult.content });

  } catch (error) {
    console.error("Error generating email:", error);
    return res.status(500).json({ error: "Failed to generate email" });
  }
})



app.get("/", (req, res) => {
  res.send("Hello World");
})






app.listen(3000, () => {
  console.log("Server is running on port 3000");
});

