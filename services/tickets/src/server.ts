import express from 'express';

const app = express();
const port = Number.parseInt(process.env.PORT ?? '3001', 10);

app.get('/health', (_request, response) => {
	response.status(200).json({ status: 'ok', service: 'tickets' });
});

app.listen(port, '0.0.0.0', () => {
	console.log(`Tickets service listening on port ${port}`);
});
